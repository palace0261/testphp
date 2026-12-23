<?php

function postJson(string $url, array $headers, array $body): array
{
    $json = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return [0, null];
    }
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
        CURLOPT_POSTFIELDS => $json,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $response = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_HTTP_CODE);
    if ($response === false) {
        error_log('Callback API transport error: ' . curl_error($curl));
    }
    curl_close($curl);
    return [$status, $response === false ? null : json_decode($response, true)];
}

function sendCallback($input, array $config, callable $post): array
{
    $phone = is_array($input) && is_string($input['phone'] ?? null) ? trim($input['phone']) : '';
    if (!preg_match('/^[0-9 ()-]+$/D', $phone)) {
        return [400, ['message' => '올바른 휴대전화 번호를 입력해 주세요.']];
    }
    $phone = preg_replace('/[^0-9]/', '', $phone);
    if (!preg_match('/^01[016789][0-9]{7,8}$/D', $phone)) {
        return [400, ['message' => '올바른 휴대전화 번호를 입력해 주세요.']];
    }
    $templateName = is_string($input['template_name'] ?? null) ? trim($input['template_name']) : '';
    $templateUrl = is_string($input['template_url'] ?? null) ? trim($input['template_url']) : '';
    $urlToValidate = strpos($templateUrl, '://') === false ? 'https://' . $templateUrl : $templateUrl;
    if ($templateName === '' || $templateUrl === '' ||
        !filter_var($urlToValidate, FILTER_VALIDATE_URL) ||
        !in_array(strtolower((string) parse_url($urlToValidate, PHP_URL_SCHEME)), ['http', 'https'], true)) {
        return [400, ['message' => '알림톡 이름과 URL을 확인해 주세요.']];
    }
    foreach (['solapi_api_key', 'solapi_api_secret', 'solapi_channel_id', 'solapi_template_id', 'flow_api_key', 'flow_user_id', 'flow_room_id'] as $key) {
        if (!isset($config[$key]) || !is_string($config[$key]) || trim($config[$key]) === '') {
            error_log('Callback configuration missing: ' . $key);
            return [500, ['message' => '서버 설정을 확인해 주세요.']];
        }
    }
    if (!preg_match('/^KA01PF[A-Za-z0-9]+$/D', $config['solapi_channel_id']) ||
        !preg_match('/^[0-9]{1,15}$/D', $config['flow_room_id'])) {
        error_log('Callback configuration invalid');
        return [500, ['message' => '서버 설정을 확인해 주세요.']];
    }

    $date = gmdate('Y-m-d\TH:i:s\Z');
    $salt = bin2hex(random_bytes(16));
    $signature = hash_hmac('sha256', $date . $salt, $config['solapi_api_secret']);
    [$status, $data] = $post('https://api.solapi.com/messages/v4/send-many/detail', [
        'Authorization: HMAC-SHA256 apiKey=' . $config['solapi_api_key'] . ', date=' . $date . ', salt=' . $salt . ', signature=' . $signature,
    ], ['messages' => [[
        'to' => $phone,
        'kakaoOptions' => [
            'pfId' => $config['solapi_channel_id'],
            'templateId' => $config['solapi_template_id'],
            'disableSms' => true,
            'variables' => ['#{홍길동}' => $templateName, '#{url}' => $templateUrl],
        ],
    ]]]);
    $count = $data['groupInfo']['count'] ?? null;
    if (!($status >= 200 && $status < 300 && is_array($count) &&
        ($count['total'] ?? null) === 1 && ($count['registeredSuccess'] ?? null) === 1 &&
        ($count['registeredFailed'] ?? null) === 0 && ($data['failedMessageList'] ?? null) === [])) {
        error_log('Callback Solapi request not confirmed, HTTP ' . $status);
        $rejected = $status >= 400 && $status < 500 ||
            (is_array($count) && ($count['total'] ?? null) === 1 &&
                ($count['registeredSuccess'] ?? null) === 0 && ($count['registeredFailed'] ?? null) === 1 &&
                is_array($data['failedMessageList'] ?? null) && count($data['failedMessageList']) === 1);
        return [502, ['message' => $rejected
            ? '알림톡 접수가 거부되었습니다. 관리자에게 문의해 주세요.'
            : '알림톡 접수 여부를 확인할 수 없습니다. 중복 발송 전 발송 내역을 확인해 주세요.']];
    }

    [$flowStatus, $flowData] = $post('https://api.flow.team/v1/chats/' . $config['flow_room_id'] . '/messages', [
        'x-flow-api-key: ' . $config['flow_api_key'],
    ], [
        'registerId' => $config['flow_user_id'],
        'contents' => "[알림톡 발송 접수]\n수신번호: " . $phone,
    ]);
    $messageId = $flowData['response']['data']['messageId'] ?? null;
    if (!($flowStatus >= 200 && $flowStatus < 300 && ($flowData['response']['success'] ?? null) === true &&
        is_string($messageId) && preg_match('/^[0-9]+$/D', $messageId))) {
        error_log('Callback Flow request not confirmed, HTTP ' . $flowStatus);
        return [502, ['message' => '알림톡은 접수되었지만 Flow 전송을 확인하지 못했습니다. 중복 발송하지 말고 Flow 채팅을 확인해 주세요.']];
    }
    return [200, ['message' => '알림톡이 접수되었고 Flow 채팅에 전송했습니다. 실제 수신 여부는 솔라피 발송 내역에서 확인해 주세요.']];
}
