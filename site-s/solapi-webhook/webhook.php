<?php
declare(strict_types=1);
require_once __DIR__ . '/common.php';
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit('Method Not Allowed');
}

try {
    $body = file_get_contents('php://input', false, null, 0, 1048577);
    if ($body === false || strlen($body) > 1048576) {
        http_response_code(413);
        exit('Payload Too Large');
    }
    if (!validSignature($body, $_SERVER['HTTP_X_SOLAPI_SIGNATURE'] ?? '', '33a089ba1a8b4f8f77d4eb2509b35102c551bcfe', time(), true)) {
        http_response_code(401);
        exit('Unauthorized');
    }
    if (($_SERVER['HTTP_X_SOLAPI_EVENT_NAME'] ?? '') !== 'SINGLE-REPORT') {
        http_response_code(400);
        exit('Invalid event');
    }
    $reports = parseReports($body);
    $db = database();
    $newFailures = [];
    $db->beginTransaction();
    $insert = $db->prepare("INSERT INTO solapi_reports (message_id, message_type, recipient, status_code, status_message, notification_status) VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        notification_status = IF(status_code IN ('2000','3000') AND VALUES(status_code) NOT IN ('2000','3000'), VALUES(notification_status), notification_status),
        message_type = IF(status_code IN ('2000','3000') AND VALUES(status_code) NOT IN ('2000','3000'), VALUES(message_type), message_type),
        recipient = IF(status_code IN ('2000','3000') AND VALUES(status_code) NOT IN ('2000','3000'), VALUES(recipient), recipient),
        status_message = IF(status_code IN ('2000','3000') AND VALUES(status_code) NOT IN ('2000','3000'), VALUES(status_message), status_message),
        status_code = IF(status_code IN ('2000','3000') AND VALUES(status_code) NOT IN ('2000','3000'), VALUES(status_code), status_code)");
    $lookup = $db->prepare('SELECT id FROM solapi_reports WHERE message_id = ?');
    foreach ($reports as $report) {
        $failure = isFailure($report['statusCode']);
        $insert->execute([$report['messageId'], $report['type'], $report['to'], $report['statusCode'], $report['statusMessage'], $failure ? 'pending' : 'not_needed']);
        if ($failure && $insert->rowCount() > 0) {
            $lookup->execute([$report['messageId']]);
            $id = $lookup->fetchColumn();
            if ($id !== false) {
                $newFailures[] = (int)$id;
            }
        }
    }
    $db->commit();
    if ($newFailures) {
        notifyReports($db, $newFailures);
    }
    echo 'OK';
} catch (InvalidArgumentException | JsonException $error) {
    http_response_code(400);
    echo 'Invalid payload';
} catch (Throwable $error) {
    if (isset($db) && $db->inTransaction()) {
        $db->rollBack();
    }
    error_log('Solapi webhook error: ' . $error->getMessage());
    http_response_code(500);
    echo 'Server error';
}
