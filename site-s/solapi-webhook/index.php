<?php
declare(strict_types=1);
require_once __DIR__ . '/common.php';
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
$localHttp = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
    && preg_match('/^(localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/iD', $_SERVER['HTTP_HOST'] ?? '')
    && (empty($_SERVER['HTTPS']) || $_SERVER['HTTPS'] === 'off');
session_set_cookie_params(['secure' => !$localHttp, 'httponly' => true, 'samesite' => 'Strict']);
session_start();

function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

$error = '';
$notice = '';
$rows = [];
$_SESSION['csrf'] = $_SESSION['csrf'] ?? bin2hex(random_bytes(32));

try {
    $db = database();
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        if (!is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['csrf'], $_POST['csrf'])) {
            http_response_code(403);
            throw new RuntimeException('요청을 확인할 수 없습니다. 페이지를 새로고침하세요.');
        }
        $action = $_POST['action'] ?? '';
        if ($action === 'login') {
            $client = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown');
            $attempt = $db->prepare('SELECT attempts FROM solapi_admin_attempts WHERE client_hash = ? AND updated_at > NOW() - INTERVAL 15 MINUTE');
            $attempt->execute([$client]);
            if ((int)$attempt->fetchColumn() >= 10) {
                http_response_code(429);
                throw new RuntimeException('로그인 시도가 너무 많습니다. 15분 뒤 다시 시도하세요.');
            }
            $password = $_POST['password'] ?? '';
            if (is_string($password) && password_verify($password, '$2y$12$BMun.nelrQHmBSpQC5nG9OHmqqCisSo/LnfvkTlDLc33Y2dqDNoSa')) {
                $db->prepare('DELETE FROM solapi_admin_attempts WHERE client_hash = ?')->execute([$client]);
                session_regenerate_id(true);
                $_SESSION['authenticated'] = true;
                $_SESSION['csrf'] = bin2hex(random_bytes(32));
            } else {
                $db->prepare('INSERT INTO solapi_admin_attempts (client_hash, attempts, updated_at) VALUES (?, 1, NOW()) ON DUPLICATE KEY UPDATE attempts = IF(updated_at <= NOW() - INTERVAL 15 MINUTE, 1, attempts + 1), updated_at = NOW()')->execute([$client]);
                throw new RuntimeException('비밀번호를 확인하세요.');
            }
        } elseif ($action === 'logout' && !empty($_SESSION['authenticated'])) {
            $_SESSION = [];
            session_destroy();
            header('Location: index.php', true, 303);
            exit;
        } elseif ($action === 'retry' && !empty($_SESSION['authenticated'])) {
            $id = $_POST['id'] ?? '';
            if (!is_string($id) || !ctype_digit($id) || $id === '0') {
                throw new RuntimeException('알림 항목을 확인하세요.');
            }
            notifyReports($db, [$id], true);
            $notice = '알림 처리 결과를 확인하세요. 전송 중인 항목은 5분 후에만 다시 시도할 수 있습니다.';
        } else {
            http_response_code(403);
            throw new RuntimeException('허용되지 않은 요청입니다.');
        }
    }
    if (!empty($_SESSION['authenticated'])) {
        $rows = $db->query('SELECT id, message_id, message_type, recipient, status_code, status_message, notification_status, notification_error, received_at FROM solapi_reports ORDER BY id DESC LIMIT 200')->fetchAll(PDO::FETCH_ASSOC);
    }
} catch (Throwable $exception) {
    if ($exception instanceof PDOException || !($exception instanceof RuntimeException)) {
        error_log('Solapi admin error: ' . $exception->getMessage());
        $error = '서버 오류가 발생했습니다. 서버 로그와 설정을 확인하세요.';
    } else {
        $error = $exception->getMessage();
    }
}
?>
<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>솔라피 발송 결과</title>
  <style>
    body{font-family:sans-serif;background:#f3f5fa;color:#202638;margin:0}main{max-width:1200px;margin:auto;padding:24px}
    .panel{background:#fff;padding:18px;border-radius:8px;margin:12px 0;overflow:auto}button{padding:8px;cursor:pointer}
    input{padding:8px}table{border-collapse:collapse;width:100%;min-width:850px}th,td{padding:9px;border-bottom:1px solid #ddd;text-align:left;overflow-wrap:anywhere}
    .error{color:#b12222}.success{color:#18743a}form{display:inline}
  </style>
</head>
<body><main>
  <h1>솔라피 발송 결과</h1>
  <?php if ($error !== ''): ?><p class="error"><?= h($error) ?></p><?php endif; ?>
  <?php if ($notice !== ''): ?><p><?= h($notice) ?></p><?php endif; ?>
  <?php if (empty($_SESSION['authenticated'])): ?>
    <div class="panel"><form method="post">
      <input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>">
      <input type="hidden" name="action" value="login">
      <label>관리자 비밀번호 <input type="password" name="password" required autocomplete="current-password"></label>
      <button type="submit">로그인</button>
    </form></div>
  <?php else: ?>
    <div class="panel">
      <p>최근 200건. 실패만 Flow에 알립니다. 결과 불명 또는 전송 중인 알림은 반드시 Flow 채팅을 확인한 후 재전송하세요.</p>
      <form method="post"><input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>"><input type="hidden" name="action" value="logout"><button type="submit">로그아웃</button></form>
      <a href="index.php">새로고침</a>
    </div>
    <div class="panel"><table><thead><tr><th>수신 시각 (서버)</th><th>메시지 ID / 유형</th><th>수신번호</th><th>솔라피 결과</th><th>Flow 알림</th><th>처리</th></tr></thead><tbody>
      <?php foreach ($rows as $row):
          $labels = ['not_needed' => '알림 없음', 'pending' => '대기', 'sending' => '전송 중 또는 결과 불명', 'sent' => '전송 완료', 'failed' => '전송 실패', 'unknown' => '결과 불명'];
          $result = $row['status_code'] === '4000' ? '성공' : (in_array($row['status_code'], ['2000', '3000'], true) ? '처리 중' : '실패');
      ?>
      <tr>
        <td><?= h($row['received_at']) ?></td>
        <td><?= h($row['message_id']) ?><br><?= h($row['message_type']) ?></td>
        <td><?= h($row['recipient']) ?></td>
        <td><?= h($result . ' (' . $row['status_code'] . ') ' . $row['status_message']) ?></td>
        <td><?= h($labels[$row['notification_status']] ?? $row['notification_status']) ?><br><?= h($row['notification_error']) ?></td>
        <td><?php if (in_array($row['notification_status'], ['pending', 'sending', 'failed', 'unknown'], true)): ?>
          <form method="post">
            <input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>">
            <input type="hidden" name="action" value="retry"><input type="hidden" name="id" value="<?= h((string)$row['id']) ?>">
            <button type="submit">Flow 채팅 확인 후 재전송</button>
          </form>
        <?php endif; ?></td>
      </tr>
      <?php endforeach; ?>
    </tbody></table></div>
  <?php endif; ?>
</main></body></html>
