<?php
declare(strict_types=1);

function loadEnvFile(string $file, bool $localFile = false): array
{
    $resolved = realpath($file);
    if ($resolved === false || !is_file($resolved) || !is_readable($resolved)) {
        throw new RuntimeException('Cannot read the configured environment file');
    }
    $documentRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($documentRoot !== false) {
        $root = rtrim(str_replace('\\', '/', $documentRoot), '/') . '/';
        $path = str_replace('\\', '/', $resolved);
        if (PHP_OS_FAMILY === 'Windows') {
            $root = strtolower($root);
            $path = strtolower($path);
        }
        $allowedLocalFile = $localFile && PHP_OS_FAMILY === 'Windows'
            && (PHP_SAPI === 'cli' || in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true))
            && realpath(__DIR__ . DIRECTORY_SEPARATOR . '.env') === $resolved;
        if (str_starts_with($path, $root) && !$allowedLocalFile) {
            throw new RuntimeException('Environment file must be outside the web document root');
        }
    }
    $autoload = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR . 'autoload.php';
    if (!is_file($autoload)) {
        throw new RuntimeException('Composer autoload is required to read the environment file');
    }
    require_once $autoload;
    return Dotenv\Dotenv::createArrayBacked(dirname($resolved), basename($resolved))->load();
}

function loadLocalEnv(): array
{
    static $values = null;
    if ($values !== null) {
        return $values;
    }
    $values = [];
    $configured = getenv('SOLAPI_ENV_FILE');
    if ($configured !== false && trim($configured) !== '') {
        $values = loadEnvFile($configured);
    } elseif (PHP_OS_FAMILY === 'Windows' &&
        (PHP_SAPI === 'cli' || in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true))) {
        $file = __DIR__ . DIRECTORY_SEPARATOR . '.env';
        if (is_file($file)) {
            $values = loadEnvFile($file, true);
        }
    }
    return $values;
}

function setting(string $name, ?string $default = null): string
{
    $localEnv = loadLocalEnv();
    $value = getenv($name);
    if ($value === false && array_key_exists($name, $localEnv)) {
        $value = $localEnv[$name];
    }
    if ($value === false && $default !== null) {
        return $default;
    }
    if ($value === false || trim($value) === '') {
        throw new RuntimeException("Missing environment variable: $name");
    }
    return trim($value);
}

function database(): PDO
{
    $port = setting('SOLAPI_DB_PORT', '32013');
    if (!ctype_digit($port) || (int)$port < 1 || (int)$port > 65535) {
        throw new RuntimeException('Invalid SOLAPI_DB_PORT');
    }
    $db = new PDO(
        'mysql:host=' . setting('SOLAPI_DB_HOST', 'svc.sel3.cloudtype.app') . ';port=' . $port . ';dbname=' . setting('SOLAPI_DB_NAME', 'sodabase') . ';charset=utf8mb4',
        setting('SOLAPI_DB_USER', 'sodabase'),
        setting('SOLAPI_DB_PASSWORD'),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false]
    );
    return $db;
}

function validSignature(string $body, string $header, string $secret, int $now): bool
{
    $parts = [];
    foreach (explode(',', $header) as $part) {
        $pair = explode('=', trim($part), 2);
        if (count($pair) !== 2 || isset($parts[$pair[0]])) {
            return false;
        }
        $parts[$pair[0]] = $pair[1];
    }
    $timestamp = $parts['t'] ?? '';
    $signature = $parts['v1'] ?? '';
    if (!preg_match('/^[0-9]{1,12}$/D', $timestamp) ||
        !preg_match('/^[a-f0-9]{64}$/D', $signature) ||
        abs($now - (int)$timestamp) > 300) {
        return false;
    }
    return hash_equals(hash_hmac('sha256', $timestamp . '.' . $body, sha1($secret)), $signature);
}

function parseReports(string $body): array
{
    $reports = json_decode($body, false, 512, JSON_THROW_ON_ERROR);
    if (!is_array($reports)) {
        throw new InvalidArgumentException('Expected an array of reports');
    }
    $parsed = [];
    foreach ($reports as $report) {
        if (!is_object($report)) {
            throw new InvalidArgumentException('Invalid report');
        }
        $report = get_object_vars($report);
        $fields = ['messageId' => 128, 'type' => 32, 'to' => 32, 'statusCode' => 16, 'statusMessage' => 500];
        foreach ($fields as $field => $limit) {
            if (!isset($report[$field]) || !is_string($report[$field]) ||
                mb_strlen($report[$field], 'UTF-8') > $limit) {
                throw new InvalidArgumentException("Invalid report field: $field");
            }
        }
        if (trim($report['messageId']) === '' || !preg_match('/^[0-9]{4}$/D', $report['statusCode'])) {
            throw new InvalidArgumentException('Invalid report identifier or status');
        }
        $parsed[] = $report;
    }
    return $parsed;
}

function isFailure(string $statusCode): bool
{
    return !in_array($statusCode, ['2000', '3000', '4000'], true);
}

function safeText(string $text): string
{
    return trim(preg_replace('/[\x00-\x1f\x7f]+/u', ' ', $text));
}

function failureMessage(array $reports): string
{
    $lines = ['[솔라피 발송 실패] ' . count($reports) . '건'];
    foreach (array_slice($reports, 0, 10) as $report) {
        $lines[] = '메시지 ID: ' . safeText($report['message_id']);
        $lines[] = '수신번호: ' . safeText($report['recipient']);
        $lines[] = '실패: ' . safeText($report['status_code']) . ' ' . mb_substr(safeText($report['status_message']), 0, 200, 'UTF-8');
        $lines[] = '';
    }
    if (count($reports) > 10) {
        $lines[] = '나머지 ' . (count($reports) - 10) . '건은 웹훅 관리 페이지에서 확인하세요.';
    }
    return implode("\n", $lines);
}

function sendFlow(array $reports): array
{
    $key = setting('SOLAPI_FLOW_API_KEY');
    $registerId = setting('SOLAPI_FLOW_REGISTER_ID', 'stage516@naver.com');
    $room = setting('SOLAPI_FLOW_ROOM_ID', '4410799');
    if (!preg_match('/^[0-9]{1,15}$/D', $room)) {
        throw new RuntimeException('Invalid SOLAPI_FLOW_ROOM_ID');
    }
    $body = json_encode(['registerId' => $registerId, 'contents' => failureMessage($reports)], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    $curl = curl_init('https://api.flow.team/v1/chats/' . $room . '/messages');
    if ($curl === false) {
        return ['failed', 'Flow 요청을 시작하지 못했습니다.'];
    }
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-flow-api-key: ' . $key],
        CURLOPT_POSTFIELDS => $body,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT_MS => 1000,
        CURLOPT_TIMEOUT_MS => 2500,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $response = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);
    if ($response === false) {
        return ['unknown', 'Flow 응답을 확인하지 못했습니다. 채팅을 확인하세요.'];
    }
    $data = json_decode($response, true);
    if ($status >= 200 && $status < 300 && ($data['response']['success'] ?? null) === true &&
        is_string($data['response']['data']['messageId'] ?? null) &&
        preg_match('/^[0-9]+$/D', $data['response']['data']['messageId'])) {
        return ['sent', ''];
    }
    if ($status >= 400 && $status < 500 && ($data['response']['success'] ?? null) === false) {
        return ['failed', "Flow 요청이 거부되었습니다 (HTTP $status)."];
    }
    return ['unknown', "Flow 응답을 확인하지 못했습니다 (HTTP $status). 채팅을 확인하세요."];
}

function notifyReports(PDO $db, array $ids, bool $manual = false): void
{
    if (!$ids) {
        return;
    }
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $allowed = $manual
        ? "(notification_status IN ('pending','failed','unknown') OR (notification_status = 'sending' AND notification_updated_at < NOW() - INTERVAL 5 MINUTE))"
        : "notification_status = 'pending'";
    $db->beginTransaction();
    try {
        $select = $db->prepare("SELECT id, message_id, recipient, status_code, status_message FROM solapi_reports WHERE id IN ($placeholders) AND $allowed FOR UPDATE");
        $select->execute($ids);
        $reports = $select->fetchAll(PDO::FETCH_ASSOC);
        if (!$reports) {
            $db->commit();
            return;
        }
        $actualIds = array_column($reports, 'id');
        $actualPlaceholders = implode(',', array_fill(0, count($actualIds), '?'));
        $claim = $db->prepare("UPDATE solapi_reports SET notification_status = 'sending', notification_error = '', notification_updated_at = NOW() WHERE id IN ($actualPlaceholders)");
        $claim->execute($actualIds);
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
    try {
        [$status, $error] = sendFlow($reports);
    } catch (Throwable $exception) {
        error_log('Solapi Flow notification configuration error: ' . $exception->getMessage());
        $status = 'unknown';
        $error = 'Flow 설정과 채팅을 확인하세요. 전송 결과를 확인하지 못했습니다.';
    }
    $update = $db->prepare("UPDATE solapi_reports SET notification_status = ?, notification_error = ?, notification_updated_at = NOW() WHERE id IN ($actualPlaceholders) AND notification_status = 'sending'");
    $update->execute(array_merge([$status, $error], $actualIds));
}
