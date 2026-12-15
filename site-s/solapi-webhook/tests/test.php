<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/common.php';

function check(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$envFile = tempnam(sys_get_temp_dir(), 'solapi-env-');
if ($envFile === false) {
    throw new RuntimeException('Could not create temporary environment file');
}
try {
    file_put_contents($envFile, "SOLAPI_TEST_FILE=from-file\nSOLAPI_TEST_OVERRIDE=from-file\n");
    $values = loadEnvFile($envFile);
    check($values['SOLAPI_TEST_FILE'] === 'from-file', 'Environment file was not loaded');
    check($values['SOLAPI_TEST_OVERRIDE'] === 'from-file', 'Environment file value is missing');
} finally {
    unlink($envFile);
}

putenv('SOLAPI_TEST_SETTING');
check(setting('SOLAPI_TEST_SETTING', 'default') === 'default', 'Default setting not used');
putenv('SOLAPI_TEST_SETTING=override');
check(setting('SOLAPI_TEST_SETTING', 'default') === 'override', 'Environment setting not used');
putenv('SOLAPI_TEST_SETTING=');
try {
    setting('SOLAPI_TEST_SETTING', 'default');
    throw new Exception('Empty setting accepted');
} catch (RuntimeException $expected) {
}
putenv('SOLAPI_TEST_SETTING');
putenv('SOLAPI_DB_HOST=process-host');
check(setting('SOLAPI_DB_HOST') === 'process-host', 'Process environment should take precedence');
putenv('SOLAPI_DB_HOST');

$body = '[{"messageId":"m1","type":"ATA","to":"01012345678","statusCode":"3104","statusMessage":"실패"}]';
$timestamp = 1700000000;
$secret = 'test-secret';
$signature = hash_hmac('sha256', $timestamp . '.' . $body, sha1($secret));
$header = "t=$timestamp,v1=$signature";
check(validSignature($body, $header, $secret, $timestamp + 300), 'Valid signature rejected');
check(!validSignature($body . ' ', $header, $secret, $timestamp), 'Modified body accepted');
check(!validSignature($body, $header, $secret, $timestamp + 301), 'Expired signature accepted');
check(!validSignature($body, $header . ',t=1', $secret, $timestamp), 'Duplicate timestamp accepted');
check(!validSignature($body, "t=$timestamp,v1=invalid", $secret, $timestamp), 'Invalid signature accepted');

$reports = parseReports($body);
check(count($reports) === 1 && $reports[0]['messageId'] === 'm1', 'Report parsing failed');
foreach (['{}', '[{"messageId":"m1"}]', '[{"messageId":"m1","type":"ATA","to":"1","statusCode":"bad","statusMessage":"x"}]'] as $invalid) {
    try {
        parseReports($invalid);
        throw new RuntimeException('Invalid report accepted');
    } catch (InvalidArgumentException $expected) {
    }
}
check(isFailure('3104') && isFailure('5000'), 'Failure not detected');
check(!isFailure('4000') && !isFailure('2000') && !isFailure('3000'), 'Nonfailure treated as failure');
$report = ['message_id' => 'm1', 'recipient' => '01012345678', 'status_code' => '3104', 'status_message' => "실패\n다음 줄"];
$message = failureMessage(array_fill(0, 11, $report));
check(str_contains($message, '실패 다음 줄') && str_contains($message, '나머지 1건'), 'Notification formatting failed');
$report['status_message'] = str_repeat('😀', 500);
check(strlen(failureMessage(array_fill(0, 10, $report))) < 10000, 'Notification is too large');
echo "All webhook unit tests passed.\n";
