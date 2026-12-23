<?php

require __DIR__ . '/send.php';
require __DIR__ . '/config.php';

function check($condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$productionHost = 'port-9000-testphp-ma6q5cjy22737d6f.sel4.cloudtype.app';
check(isAllowedKasOrigin('https://' . $productionHost, $productionHost, 'http'), 'proxied production HTTPS');
check(isAllowedKasOrigin('http://localhost:5500', '127.0.0.1:8000', 'http'), 'local preview');
check(isAllowedKasOrigin('https://example.test', 'example.test', 'https'), 'same origin');
check(!isAllowedKasOrigin('https://evil.test', $productionHost, 'http'), 'untrusted origin rejected');
check(!isAllowedKasOrigin('https://' . $productionHost, 'evil.test', 'http'), 'wrong host rejected');
check(!isAllowedKasOrigin('', $productionHost, 'http'), 'missing origin rejected');

$config = [
    'solapi_api_key' => 'test-key',
    'solapi_api_secret' => 'test-secret',
    'solapi_channel_id' => 'KA01PF123',
    'solapi_template_id' => 'KA01TP123',
    'flow_api_key' => 'test-flow',
    'flow_user_id' => 'user@example.test',
    'flow_room_id' => '4495952',
];
$input = ['phone' => '010-1234-5678', 'template_name' => '고객', 'template_url' => 'https://example.test/guide'];
$calls = [];
$accepted = ['groupInfo' => ['count' => ['total' => 1, 'registeredSuccess' => 1, 'registeredFailed' => 0]], 'failedMessageList' => []];
$post = function ($url, $headers, $body) use (&$calls, $accepted) {
    $calls[] = [$url, $headers, $body];
    return count($calls) === 1
        ? [200, $accepted]
        : [200, ['response' => ['success' => true, 'data' => ['messageId' => '123']]]];
};
[$status] = sendCallback($input, $config, $post);
check($status === 200 && count($calls) === 2, 'successful send');
check($calls[0][2]['messages'][0]['to'] === '01012345678', 'normalized phone');
check($calls[0][2]['messages'][0]['kakaoOptions']['variables'] === ['#{홍길동}' => '고객', '#{url}' => 'https://example.test/guide'], 'template variables');
check($calls[1][2]['registerId'] === 'user@example.test' && strpos($calls[1][2]['contents'], '01012345678') !== false, 'flow content');

$calls = [];
$businessConfig = $config;
$businessConfig['solapi_channel_id'] = 'KA01PF2612230331150692dICsDFbZTH';
$businessConfig['solapi_template_id'] = 'KA01TP221025083117992xkz17KyvNbr';
[$status] = sendCallback($input, $businessConfig, $post);
check($status === 200 && count($calls) === 2, 'business send and flow');
check($calls[0][2]['messages'][0]['kakaoOptions']['pfId'] === $businessConfig['solapi_channel_id'] &&
    $calls[0][2]['messages'][0]['kakaoOptions']['templateId'] === $businessConfig['solapi_template_id'], 'business channel and template');
check($calls[1][2]['registerId'] === 'user@example.test' && strpos($calls[1][2]['contents'], '01012345678') !== false, 'business flow content');

$calls = [];
$suffixInput = $input;
$suffixInput['template_url'] = 'example.test/guide';
[$status] = sendCallback($suffixInput, $config, $post);
check($status === 200 && $calls[0][2]['messages'][0]['kakaoOptions']['variables']['#{url}'] === 'example.test/guide', 'template URL without scheme');

$calls = [];
[$status] = sendCallback(array_merge($input, ['phone' => 'bad']), $config, $post);
check($status === 400 && !$calls, 'invalid phone');
foreach ([['template_name' => ''], ['template_url' => ''], ['template_url' => 'javascript://example.test'], ['template_name' => []]] as $invalidInput) {
    [$status] = sendCallback(array_merge($input, $invalidInput), $config, $post);
    check($status === 400 && !$calls, 'invalid template input');
}
[$status] = sendCallback(['phone' => '01012345678'], $config, $post);
check($status === 400 && !$calls, 'missing template input');
$invalid = $config;
$invalid['solapi_channel_id'] = 'KA01GI123';
[$status] = sendCallback($input, $invalid, $post);
check($status === 500 && !$calls, 'group id is not channel id');
foreach (['solapi_api_key', 'solapi_api_secret', 'flow_api_key'] as $key) {
    $invalid = $config;
    $invalid[$key] = '';
    [$status] = sendCallback($input, $invalid, $post);
    check($status === 500 && !$calls, 'missing secret: ' . $key);
}

$failedCalls = 0;
[$status, $result] = sendCallback($input, $config, function () use (&$failedCalls) {
    $failedCalls++;
    return [200, ['groupInfo' => ['count' => ['total' => 1, 'registeredSuccess' => 0, 'registeredFailed' => 1]], 'failedMessageList' => [['statusCode' => '4000']]]];
});
check($status === 502 && $failedCalls === 1 && strpos($result['message'], '거부') !== false, 'failed solapi skips flow');

$failedCalls = 0;
[$status, $result] = sendCallback($input, $config, function () use (&$failedCalls, $accepted) {
    $failedCalls++;
    return $failedCalls === 1 ? [200, $accepted] : [0, null];
});
check($status === 502 && $failedCalls === 2 && strpos($result['message'], '알림톡은 접수') !== false, 'flow failure reports partial success');

$failedCalls = 0;
[$status, $result] = sendCallback($input, $config, function () use (&$failedCalls) {
    $failedCalls++;
    return [0, null];
});
check($status === 502 && $failedCalls === 1 && strpos($result['message'], '확인할 수 없습니다') !== false, 'unknown solapi result');

$oldFile = getenv('SOLAPI_KAS_ENV_FILE');
$oldKey = getenv('SOLAPI_KAS_API_KEY');
$oldSecret = getenv('solapistage');
$oldFlow = getenv('flowapistage');
$envFile = tempnam(sys_get_temp_dir(), 'kas');
try {
    file_put_contents($envFile, "SOLAPI_KAS_API_KEY=local-test-key\nsolapistage=local-test-secret\nflowapistage=local-flow-key\n");
    putenv('SOLAPI_KAS_ENV_FILE=' . $envFile);
    putenv('SOLAPI_KAS_API_KEY');
    putenv('solapistage');
    putenv('flowapistage');
    loadKasEnvironment();
    check(getenv('SOLAPI_KAS_API_KEY') === 'local-test-key' && getenv('solapistage') === 'local-test-secret' && getenv('flowapistage') === 'local-flow-key', 'dotenv loading');
    putenv('SOLAPI_KAS_API_KEY=server-test-key');
    loadKasEnvironment();
    check(getenv('SOLAPI_KAS_API_KEY') === 'server-test-key', 'server environment overrides dotenv');

    putenv('SOLAPI_KAS_ENV_FILE=' . __FILE__);
    $rejected = false;
    try {
        loadKasEnvironment();
    } catch (RuntimeException $error) {
        $rejected = $error->getMessage() === 'Environment file must be outside the repository and web root';
    }
    check($rejected, 'dotenv inside repository rejected');
} finally {
    $oldFile === false ? putenv('SOLAPI_KAS_ENV_FILE') : putenv('SOLAPI_KAS_ENV_FILE=' . $oldFile);
    $oldKey === false ? putenv('SOLAPI_KAS_API_KEY') : putenv('SOLAPI_KAS_API_KEY=' . $oldKey);
    $oldSecret === false ? putenv('solapistage') : putenv('solapistage=' . $oldSecret);
    $oldFlow === false ? putenv('flowapistage') : putenv('flowapistage=' . $oldFlow);
    unlink($envFile);
}
echo "Callback tests passed\n";
