<?php
/**
 * ilogen 주문 등록 API
 * UI에서 받은 데이터를 Playwright를 통해 ilogen에 자동 등록
 */

header('Content-Type: application/json; charset=utf-8');

function handleRequest() {
    $data = json_decode(file_get_contents('php://input'), true);
    $action = $data['action'] ?? null;

    if (!$action) {
        return errorResponse('action 파라미터가 필요합니다');
    }

    try {
        switch ($action) {
            case 'test_login':
                return testLogin($data);
            case 'submit_order':
                return submitOrder($data);
            default:
                return errorResponse("알 수 없는 action: {$action}");
        }
    } catch (Exception $e) {
        return errorResponse($e->getMessage());
    }
}

/**
 * 로그인 테스트
 */
function testLogin($data) {
    $userId = $data['user_id'] ?? null;
    $password = $data['password'] ?? null;

    if (!$userId || !$password) {
        return errorResponse('user_id와 password가 필요합니다');
    }

    try {
        // Node.js 스크립트 실행 (로그인만 테스트)
        $scriptPath = __DIR__ . '/ilogen_automation.js';
        
        // 환경 변수 설정
        $env = [
            'ILOGEN_USER_ID' => $userId,
            'ILOGEN_PASSWORD' => $password,
            'ILOGEN_ACTION' => 'test_login'
        ];

        // Node.js 실행
        $output = runNodeScript($scriptPath, $env);

        if (strpos($output, 'SUCCESS') !== false) {
            return successResponse([
                'message' => 'ilogen 로그인 성공',
                'output' => $output
            ]);
        } else {
            return errorResponse('ilogen 로그인 실패: ' . $output);
        }
    } catch (Exception $e) {
        return errorResponse($e->getMessage());
    }
}

/**
 * 주문 등록
 */
function submitOrder($data) {
    $required = ['user_id', 'password', 'consignee_name', 'consignee_phone', 'consignee_address', 'product_info'];
    
    foreach ($required as $field) {
        if (empty($data[$field])) {
            return errorResponse("{$field}가 필요합니다");
        }
    }

    try {
        $scriptPath = __DIR__ . '/ilogen_automation.js';
        
        // 환경 변수 설정
        $env = [
            'ILOGEN_USER_ID' => $data['user_id'],
            'ILOGEN_PASSWORD' => $data['password'],
            'ILOGEN_ORDER_ID' => $data['order_id'] ?? 'ORD-' . date('YmdHis'),
            'ILOGEN_ORDER_DATE' => $data['order_date'] ?? date('Y-m-d'),
            'ILOGEN_CONSIGNEE_NAME' => $data['consignee_name'],
            'ILOGEN_CONSIGNEE_PHONE' => $data['consignee_phone'],
            'ILOGEN_CONSIGNEE_ADDRESS' => $data['consignee_address'],
            'ILOGEN_CONSIGNEE_EMAIL' => $data['consignee_email'] ?? '',
            'ILOGEN_PRODUCT_INFO' => $data['product_info'],
            'ILOGEN_QUANTITY' => $data['quantity'] ?? '1',
            'ILOGEN_WEIGHT' => $data['weight'] ?? '',
            'ILOGEN_MEMO' => $data['memo'] ?? '',
            'ILOGEN_ACTION' => 'submit_order'
        ];

        // Node.js 실행
        $output = runNodeScript($scriptPath, $env);

        if (strpos($output, 'SUCCESS') !== false) {
            // DB에 저장
            saveOrderToDatabase($data, 'success');
            
            return successResponse([
                'message' => 'ilogen에 주문이 등록되었습니다',
                'order_id' => $data['order_id'],
                'output' => $output
            ]);
        } else {
            saveOrderToDatabase($data, 'error', $output);
            return errorResponse('주문 등록 실패: ' . $output);
        }
    } catch (Exception $e) {
        saveOrderToDatabase($data, 'error', $e->getMessage());
        return errorResponse($e->getMessage());
    }
}

/**
 * Node.js 스크립트 실행
 */
function runNodeScript($scriptPath, $env) {
    $timeout = 60; // 60초 제한
    
    // Windows의 경우
    if (strtoupper(substr(PHP_OS, 0, 3)) === 'WIN') {
        // 환경 변수 설정 후 node 실행
        $cmd = 'cmd /C "';
        foreach ($env as $key => $value) {
            // 특수 문자 이스케이프
            $value = str_replace('"', '\"', $value);
            $cmd .= "set {$key}={$value} && ";
        }
        $cmd .= "node " . escapeshellarg($scriptPath) . '"';
    } else {
        // Linux/Mac의 경우
        $cmd = '';
        foreach ($env as $key => $value) {
            $cmd .= escapeshellarg($key) . '=' . escapeshellarg($value) . ' ';
        }
        $cmd .= 'node ' . escapeshellarg($scriptPath);
    }

    $descriptorspec = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];

    $process = proc_open($cmd, $descriptorspec, $pipes);

    if (!is_resource($process)) {
        throw new Exception('Node.js 프로세스를 시작할 수 없습니다');
    }

    fclose($pipes[0]);

    $output = stream_get_contents($pipes[1]);
    $error = stream_get_contents($pipes[2]);

    fclose($pipes[1]);
    fclose($pipes[2]);

    proc_close($process);

    return $output ?: $error;
}

/**
 * 주문 정보를 DB에 저장
 */
function saveOrderToDatabase($data, $status = 'pending', $error_message = null) {
    try {
        // DB 연결 (flow chat과 동일한 연결)
        $conn = new mysqli(
            'svc.sel4.cloudtype.app:31446',
            'root',
            'palace0261@@',
            'ilogen_data'
        );

        if ($conn->connect_error) {
            error_log("DB 연결 실패: " . $conn->connect_error);
            return false;
        }

        $conn->set_charset('utf8mb4');

        // orders 테이블에 저장
        $stmt = $conn->prepare("
            INSERT INTO orders (
                order_id, order_date, status, customer_name,
                consignee_name, consignee_address, consignee_phone, consignee_email,
                product_info, quantity, weight, memo, delivery_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
            ON DUPLICATE KEY UPDATE
                status = VALUES(status),
                updated_at = CURRENT_TIMESTAMP
        ");

        if (!$stmt) {
            error_log("Prepare 실패: " . $conn->error);
            $conn->close();
            return false;
        }

        $orderId = $data['order_id'] ?? 'ORD-' . time();
        $orderDate = $data['order_date'] ?? date('Y-m-d');
        $customerName = $data['customer_name'] ?? 'Unknown';

        $stmt->bind_param(
            'sssssssssdsss',
            $orderId,
            $orderDate,
            $status,
            $customerName,
            $data['consignee_name'],
            $data['consignee_address'],
            $data['consignee_phone'],
            $data['consignee_email'],
            $data['product_info'],
            $data['quantity'],
            $data['weight'],
            $data['memo']
        );

        $result = $stmt->execute();
        $stmt->close();
        $conn->close();

        return $result;
    } catch (Exception $e) {
        error_log("주문 저장 오류: " . $e->getMessage());
        return false;
    }
}

function successResponse($data) {
    echo json_encode([
        'success' => true,
        'data' => $data
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

function errorResponse($message) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => $message
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

// 요청 처리
handleRequest();
?>
