<?php

require_once __DIR__ . '/send.php';
require_once __DIR__ . '/config.php';

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$sameOrigin = $origin !== '' && hash_equals($scheme . '://' . $host, $origin);
$localOrigins = ['http://127.0.0.1:5500', 'http://localhost:5500'];
$localOrigin = in_array($origin, $localOrigins, true) && $host === '127.0.0.1:8000';
if (!$sameOrigin && !$localOrigin) {
    http_response_code(403);
    exit;
}
header('Access-Control-Allow-Origin: ' . $origin);
header('Vary: Origin');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['message' => 'POST 요청만 허용됩니다.'], JSON_UNESCAPED_UNICODE);
    exit;
}
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
    http_response_code(415);
    echo json_encode(['message' => 'JSON 요청만 허용됩니다.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
try {
    loadKasEnvironment();
} catch (RuntimeException | InvalidArgumentException $error) {
    error_log('Callback configuration error: ' . $error->getMessage());
    http_response_code(500);
    echo json_encode(['message' => '서버 설정을 확인해 주세요.'], JSON_UNESCAPED_UNICODE);
    exit;
}
$config = [
    'solapi_api_key' => getenv('SOLAPI_KAS_API_KEY') ?: '',
    'solapi_api_secret' => getenv('solapistage') ?: '',
    'flow_api_key' => getenv('flowapistage') ?: '',
    'solapi_channel_id' => 'KA01PF260916025633778vvlIHv58D7i', // 채널 그룹 KA01GI221025035335246N7g6kdXERwJ에 속한 KA01PF 채널 ID
    'solapi_template_id' => 'KA01TP221025083117992xkz17KyvNbr',
    'flow_user_id' => 'stage516@naver.com',
    'flow_room_id' => '4495952',
];
[$status, $result] = sendCallback($input, $config, 'postJson');
http_response_code($status);
echo json_encode($result, JSON_UNESCAPED_UNICODE);