<?php
/**
 * ilogen REST API
 * 주문, 배송, 예약, 로그인 정보 조회 및 관리
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

require_once 'db_ilogen.php';

function handleRequest() {
    $action = $_GET['action'] ?? $_POST['action'] ?? null;
    
    if (!$action) {
        return errorResponse('action 파라미터가 필요합니다');
    }
    
    try {
        switch ($action) {
            case 'get_orders':
                return getOrders();
            case 'get_tracking':
                return getTracking();
            case 'get_reservations':
                return getReservations();
            case 'get_login_status':
                return getLoginStatusAction();
            case 'save_login':
                return saveLoginAction();
            case 'save_order':
                return saveOrderAction();
            case 'save_tracking':
                return saveTrackingAction();
            case 'get_stats':
                return getStatsAction();
            case 'get_collection_logs':
                return getCollectionLogsAction();
            case 'test_connection':
                return testConnection();
            default:
                return errorResponse("알 수 없는 action: {$action}");
        }
    } catch (Exception $e) {
        return errorResponse($e->getMessage());
    }
}

function getOrders() {
    $conn = connectIloGenDB();
    
    $limit = (int)($_GET['limit'] ?? 50);
    $offset = (int)($_GET['offset'] ?? 0);
    $status = $_GET['status'] ?? null;
    $delivery_status = $_GET['delivery_status'] ?? null;
    
    $query = "SELECT * FROM orders WHERE 1=1";
    $params = [];
    $types = '';
    
    if ($status) {
        $query .= " AND status = ?";
        $params[] = $status;
        $types .= 's';
    }
    
    if ($delivery_status) {
        $query .= " AND delivery_status = ?";
        $params[] = $delivery_status;
        $types .= 's';
    }
    
    $query .= " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    $params[] = $limit;
    $params[] = $offset;
    $types .= 'ii';
    
    $stmt = $conn->prepare($query);
    if ($params) {
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    $result = $stmt->get_result();
    $orders = $result->fetch_all(MYSQLI_ASSOC);
    
    // 전체 개수
    $countStmt = $conn->query("SELECT COUNT(*) as total FROM orders");
    $total = $countStmt->fetch_assoc()['total'];
    
    return successResponse([
        'orders' => $orders,
        'total_count' => $total,
        'limit' => $limit,
        'offset' => $offset
    ]);
}

function getTracking() {
    $conn = connectIloGenDB();
    
    $limit = (int)($_GET['limit'] ?? 50);
    $offset = (int)($_GET['offset'] ?? 0);
    $current_status = $_GET['current_status'] ?? null;
    $order_id = $_GET['order_id'] ?? null;
    
    $query = "SELECT * FROM tracking WHERE 1=1";
    $params = [];
    $types = '';
    
    if ($current_status) {
        $query .= " AND current_status = ?";
        $params[] = $current_status;
        $types .= 's';
    }
    
    if ($order_id) {
        $query .= " AND order_id = ?";
        $params[] = $order_id;
        $types .= 's';
    }
    
    $query .= " ORDER BY updated_at DESC LIMIT ? OFFSET ?";
    $params[] = $limit;
    $params[] = $offset;
    $types .= 'ii';
    
    $stmt = $conn->prepare($query);
    if ($params) {
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    $result = $stmt->get_result();
    $trackings = $result->fetch_all(MYSQLI_ASSOC);
    
    // 전체 개수
    $countStmt = $conn->query("SELECT COUNT(*) as total FROM tracking");
    $total = $countStmt->fetch_assoc()['total'];
    
    return successResponse([
        'trackings' => $trackings,
        'total_count' => $total
    ]);
}

function getReservations() {
    $conn = connectIloGenDB();
    
    $limit = (int)($_GET['limit'] ?? 50);
    $offset = (int)($_GET['offset'] ?? 0);
    $status = $_GET['status'] ?? null;
    
    $query = "SELECT * FROM reservations WHERE 1=1";
    $params = [];
    $types = '';
    
    if ($status) {
        $query .= " AND status = ?";
        $params[] = $status;
        $types .= 's';
    }
    
    $query .= " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    $params[] = $limit;
    $params[] = $offset;
    $types .= 'ii';
    
    $stmt = $conn->prepare($query);
    if ($params) {
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    $result = $stmt->get_result();
    $reservations = $result->fetch_all(MYSQLI_ASSOC);
    
    // 전체 개수
    $countStmt = $conn->query("SELECT COUNT(*) as total FROM reservations");
    $total = $countStmt->fetch_assoc()['total'];
    
    return successResponse([
        'reservations' => $reservations,
        'total_count' => $total
    ]);
}

function getLoginStatusAction() {
    $status = getIloGenLoginStatus();
    return $status['success'] ? successResponse($status) : errorResponse($status['error']);
}

function saveLoginAction() {
    $data = json_decode(file_get_contents('php://input'), true);
    $userId = $data['user_id'] ?? null;
    $userName = $data['user_name'] ?? null;
    
    if (!$userId) {
        return errorResponse('user_id가 필요합니다');
    }
    
    $result = saveIloGenLogin($userId, $userName);
    return $result['success'] ? successResponse($result) : errorResponse($result['error']);
}

function saveOrderAction() {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $required = ['order_id', 'customer_name', 'consignee_name'];
    foreach ($required as $field) {
        if (empty($data[$field])) {
            return errorResponse("{$field}가 필요합니다");
        }
    }
    
    $orderData = [
        'order_id' => $data['order_id'],
        'order_date' => $data['order_date'] ?? date('Y-m-d'),
        'order_time' => $data['order_time'] ?? date('Y-m-d H:i:s'),
        'status' => $data['status'] ?? '진행중',
        'customer_name' => $data['customer_name'],
        'consignee_name' => $data['consignee_name'],
        'consignee_address' => $data['consignee_address'] ?? null,
        'consignee_phone' => $data['consignee_phone'] ?? null,
        'product_info' => $data['product_info'] ?? null,
        'quantity' => (int)($data['quantity'] ?? 1),
        'weight' => (float)($data['weight'] ?? 0),
        'service_type' => $data['service_type'] ?? '표준배송',
        'tracking_number' => $data['tracking_number'] ?? null,
        'delivery_date' => $data['delivery_date'] ?? null,
        'delivery_status' => $data['delivery_status'] ?? '배송예정',
        'special_request' => $data['special_request'] ?? null,
        'memo' => $data['memo'] ?? null,
    ];
    
    if (saveIloGenOrder($orderData)) {
        logCollection('order', 'success', "Order {$data['order_id']} saved");
        return successResponse(['message' => '주문 저장 성공', 'order_id' => $data['order_id']]);
    }
    
    return errorResponse('주문 저장 실패');
}

function saveTrackingAction() {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $required = ['order_id', 'tracking_number', 'current_status'];
    foreach ($required as $field) {
        if (empty($data[$field])) {
            return errorResponse("{$field}가 필요합니다");
        }
    }
    
    $trackingData = [
        'order_id' => $data['order_id'],
        'tracking_number' => $data['tracking_number'],
        'current_status' => $data['current_status'],
        'current_location' => $data['current_location'] ?? null,
        'last_update' => $data['last_update'] ?? date('Y-m-d H:i:s'),
        'next_step' => $data['next_step'] ?? null,
        'estimated_delivery' => $data['estimated_delivery'] ?? null,
        'status_history' => $data['status_history'] ?? [],
    ];
    
    if (saveIloGenTracking($trackingData)) {
        logCollection('tracking', 'success', "Tracking for {$data['order_id']} updated");
        return successResponse(['message' => '추적 정보 저장 성공']);
    }
    
    return errorResponse('추적 정보 저장 실패');
}

function getStatsAction() {
    $result = getIloGenStats();
    return $result['success'] ? successResponse($result['stats']) : errorResponse($result['error']);
}

function getCollectionLogsAction() {
    $conn = connectIloGenDB();
    
    $limit = (int)($_GET['limit'] ?? 50);
    $log_type = $_GET['log_type'] ?? null;
    
    $query = "SELECT * FROM collection_logs WHERE 1=1";
    $params = [];
    $types = '';
    
    if ($log_type) {
        $query .= " AND log_type = ?";
        $params[] = $log_type;
        $types .= 's';
    }
    
    $query .= " ORDER BY created_at DESC LIMIT ?";
    $params[] = $limit;
    $types .= 'i';
    
    $stmt = $conn->prepare($query);
    if ($params) {
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    $result = $stmt->get_result();
    $logs = $result->fetch_all(MYSQLI_ASSOC);
    
    return successResponse(['logs' => $logs]);
}

function testConnection() {
    try {
        $conn = connectIloGenDB();
        $result = $conn->query("SELECT 1");
        
        return successResponse([
            'message' => '데이터베이스 연결 성공',
            'database' => 'ilogen_data',
            'connected' => true
        ]);
    } catch (Exception $e) {
        return errorResponse("연결 실패: " . $e->getMessage());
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
