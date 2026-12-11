<?php
/**
 * ilogen 로그인 및 데이터 연결 라이브러리
 * https://logis.ilogen.com 데이터 수집용
 */

// ilogen 연결 정보
$iloGenConfig = [
    'base_url' => 'https://logis.ilogen.com',
    'login_url' => 'https://logis.ilogen.com/common/html/main.html',
    'api_url' => 'https://logis.ilogen.com/api',
    'user_id' => $_SERVER['ILOGEN_USER_ID'] ?? '20354189',
    'user_pass' => $_SERVER['ILOGEN_PASSWORD'] ?? '',
];

// MariaDB 연결 정보 (Flow Chat과 동일)
$dbHost = 'svc.sel4.cloudtype.app:31446';
$dbPort = 31446;
$dbUser = 'root';
$dbPass = 'palace0261@@';
$dbName = 'palace0261';

// ilogen 데이터베이스명
$iloGenDb = 'ilogen_data';

/**
 * ilogen 데이터베이스 연결 및 테이블 초기화
 */
function connectIloGenDB() {
    global $dbHost, $dbUser, $dbPass, $dbName, $iloGenDb;
    
    try {
        // 메인 데이터베이스 연결
        $conn = new mysqli($dbHost, $dbUser, $dbPass, $dbName);
        
        if ($conn->connect_error) {
            throw new Exception("연결 실패: " . $conn->connect_error);
        }
        
        $conn->set_charset('utf8mb4');
        
        // ilogen 데이터베이스 생성 (없으면)
        $createDbSql = "CREATE DATABASE IF NOT EXISTS `{$iloGenDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci";
        if (!$conn->query($createDbSql)) {
            throw new Exception("데이터베이스 생성 실패: " . $conn->error);
        }
        
        // ilogen 데이터베이스 선택
        if (!$conn->select_db($iloGenDb)) {
            throw new Exception("데이터베이스 선택 실패: " . $conn->error);
        }
        
        // 주문 정보 테이블
        $createTableSql = "
            CREATE TABLE IF NOT EXISTS `orders` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                `order_id` VARCHAR(64) NOT NULL UNIQUE COMMENT '주문 ID',
                `order_date` DATE COMMENT '주문 날짜',
                `order_time` DATETIME COMMENT '주문 시간',
                `status` VARCHAR(32) COMMENT '주문 상태 (예약/진행중/완료/취소)',
                `customer_name` VARCHAR(255) COMMENT '고객명',
                `consignee_name` VARCHAR(255) COMMENT '수하인명',
                `consignee_address` TEXT COMMENT '수하인 주소',
                `consignee_phone` VARCHAR(20) COMMENT '수하인 연락처',
                `product_info` TEXT COMMENT '상품정보',
                `quantity` INT COMMENT '수량',
                `weight` DECIMAL(10,2) COMMENT '무게',
                `service_type` VARCHAR(64) COMMENT '배송 서비스 유형',
                `tracking_number` VARCHAR(64) COMMENT '추적 번호',
                `delivery_date` DATE COMMENT '배송 예정일',
                `delivery_status` VARCHAR(32) COMMENT '배송 상태',
                `special_request` TEXT COMMENT '특수 요청사항',
                `memo` TEXT COMMENT '메모',
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                KEY `order_date_idx` (`order_date`),
                KEY `status_idx` (`status`),
                KEY `delivery_status_idx` (`delivery_status`),
                KEY `created_at_idx` (`created_at`)
            ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        ";
        
        if (!$conn->query($createTableSql)) {
            throw new Exception("주문 테이블 생성 실패: " . $conn->error);
        }
        
        // 배송 현황 테이블
        $trackingTableSql = "
            CREATE TABLE IF NOT EXISTS `tracking` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                `tracking_id` VARCHAR(64) NOT NULL UNIQUE COMMENT '추적 ID',
                `order_id` VARCHAR(64) NOT NULL COMMENT '주문 ID',
                `tracking_number` VARCHAR(64) COMMENT '추적 번호',
                `current_status` VARCHAR(64) COMMENT '현재 상태',
                `current_location` VARCHAR(255) COMMENT '현재 위치',
                `last_update` DATETIME COMMENT '마지막 업데이트',
                `next_step` VARCHAR(255) COMMENT '다음 단계',
                `estimated_delivery` DATE COMMENT '예상 배송일',
                `status_history` JSON COMMENT '상태 변경 이력',
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                UNIQUE KEY `order_tracking_idx` (`order_id`, `tracking_number`),
                KEY `tracking_number_idx` (`tracking_number`),
                KEY `current_status_idx` (`current_status`),
                KEY `updated_at_idx` (`updated_at`)
            ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        ";
        
        if (!$conn->query($trackingTableSql)) {
            throw new Exception("배송 추적 테이블 생성 실패: " . $conn->error);
        }
        
        // 예약 정보 테이블
        $reservationTableSql = "
            CREATE TABLE IF NOT EXISTS `reservations` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                `reservation_id` VARCHAR(64) NOT NULL UNIQUE COMMENT '예약 ID',
                `reservation_date` DATE COMMENT '예약 날짜',
                `reservation_time` DATETIME COMMENT '예약 시간',
                `status` VARCHAR(32) COMMENT '예약 상태',
                `customer_id` VARCHAR(64) COMMENT '고객 ID',
                `customer_name` VARCHAR(255) COMMENT '고객명',
                `phone` VARCHAR(20) COMMENT '연락처',
                `service_type` VARCHAR(64) COMMENT '서비스 유형',
                `quantity` INT COMMENT '예약 수량',
                `special_request` TEXT COMMENT '특수 요청',
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                KEY `reservation_date_idx` (`reservation_date`),
                KEY `status_idx` (`status`),
                KEY `created_at_idx` (`created_at`)
            ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        ";
        
        if (!$conn->query($reservationTableSql)) {
            throw new Exception("예약 테이블 생성 실패: " . $conn->error);
        }
        
        // 로그인 세션 테이블
        $sessionTableSql = "
            CREATE TABLE IF NOT EXISTS `sessions` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                `session_id` VARCHAR(128) NOT NULL UNIQUE,
                `user_id` VARCHAR(64),
                `user_name` VARCHAR(255),
                `login_time` DATETIME,
                `last_activity` DATETIME,
                `status` VARCHAR(32),
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                KEY `user_id_idx` (`user_id`),
                KEY `login_time_idx` (`login_time`),
                KEY `created_at_idx` (`created_at`)
            ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        ";
        
        if (!$conn->query($sessionTableSql)) {
            throw new Exception("세션 테이블 생성 실패: " . $conn->error);
        }
        
        // 데이터 수집 로그 테이블
        $logTableSql = "
            CREATE TABLE IF NOT EXISTS `collection_logs` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                `log_type` VARCHAR(64) COMMENT '로그 타입 (login/order/tracking 등)',
                `status` VARCHAR(32) COMMENT '상태 (success/error/warning)',
                `message` TEXT COMMENT '메시지',
                `data_count` INT COMMENT '수집된 데이터 개수',
                `execution_time_ms` INT COMMENT '실행 시간 (ms)',
                `error_message` TEXT COMMENT '에러 메시지',
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                KEY `log_type_idx` (`log_type`),
                KEY `status_idx` (`status`),
                KEY `created_at_idx` (`created_at`)
            ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        ";
        
        if (!$conn->query($logTableSql)) {
            throw new Exception("로그 테이블 생성 실패: " . $conn->error);
        }
        
        return $conn;
    } catch (Exception $e) {
        error_log("ilogen DB 연결 오류: " . $e->getMessage());
        throw $e;
    }
}

/**
 * ilogen 로그인 상태 확인
 */
function getIloGenLoginStatus() {
    global $iloGenConfig;
    
    try {
        $conn = connectIloGenDB();
        
        // 가장 최근 세션 확인
        $result = $conn->query("
            SELECT * FROM sessions 
            WHERE user_id = '{$iloGenConfig['user_id']}'
            ORDER BY login_time DESC 
            LIMIT 1
        ");
        
        if ($result && $result->num_rows > 0) {
            $session = $result->fetch_assoc();
            return [
                'success' => true,
                'is_logged_in' => ($session['status'] === 'active'),
                'user_id' => $session['user_id'],
                'user_name' => $session['user_name'],
                'login_time' => $session['login_time'],
                'last_activity' => $session['last_activity']
            ];
        }
        
        return [
            'success' => true,
            'is_logged_in' => false,
            'message' => '로그인 정보 없음'
        ];
    } catch (Exception $e) {
        return [
            'success' => false,
            'error' => $e->getMessage()
        ];
    }
}

/**
 * ilogen 로그인 기록 저장
 */
function saveIloGenLogin($userId, $userName = null) {
    try {
        $conn = connectIloGenDB();
        $sessionId = bin2hex(random_bytes(32));
        $loginTime = date('Y-m-d H:i:s');
        
        $stmt = $conn->prepare("
            INSERT INTO sessions (session_id, user_id, user_name, login_time, last_activity, status)
            VALUES (?, ?, ?, ?, ?, 'active')
        ");
        
        $stmt->bind_param('sssss', $sessionId, $userId, $userName, $loginTime, $loginTime);
        
        if ($stmt->execute()) {
            logCollection('login', 'success', "User {$userId} logged in successfully");
            return [
                'success' => true,
                'session_id' => $sessionId,
                'message' => '로그인 성공'
            ];
        }
        
        return [
            'success' => false,
            'error' => '로그인 저장 실패'
        ];
    } catch (Exception $e) {
        logCollection('login', 'error', $e->getMessage());
        return [
            'success' => false,
            'error' => $e->getMessage()
        ];
    }
}

/**
 * 주문 데이터 저장
 */
function saveIloGenOrder($orderData) {
    try {
        $conn = connectIloGenDB();
        
        $stmt = $conn->prepare("
            INSERT INTO orders (
                order_id, order_date, order_time, status, customer_name, 
                consignee_name, consignee_address, consignee_phone, 
                product_info, quantity, weight, service_type, 
                tracking_number, delivery_date, delivery_status, special_request, memo
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                status = VALUES(status),
                delivery_status = VALUES(delivery_status),
                updated_at = CURRENT_TIMESTAMP
        ");
        
        $stmt->bind_param(
            'sssssssssidssssss',
            $orderData['order_id'],
            $orderData['order_date'],
            $orderData['order_time'],
            $orderData['status'],
            $orderData['customer_name'],
            $orderData['consignee_name'],
            $orderData['consignee_address'],
            $orderData['consignee_phone'],
            $orderData['product_info'],
            $orderData['quantity'],
            $orderData['weight'],
            $orderData['service_type'],
            $orderData['tracking_number'],
            $orderData['delivery_date'],
            $orderData['delivery_status'],
            $orderData['special_request'],
            $orderData['memo']
        );
        
        return $stmt->execute();
    } catch (Exception $e) {
        error_log("주문 저장 오류: " . $e->getMessage());
        return false;
    }
}

/**
 * 배송 추적 정보 저장
 */
function saveIloGenTracking($trackingData) {
    try {
        $conn = connectIloGenDB();
        
        $statusHistoryJson = json_encode($trackingData['status_history'] ?? []);
        
        $stmt = $conn->prepare("
            INSERT INTO tracking (
                tracking_id, order_id, tracking_number, current_status, 
                current_location, last_update, next_step, estimated_delivery, status_history
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                current_status = VALUES(current_status),
                current_location = VALUES(current_location),
                last_update = VALUES(last_update),
                next_step = VALUES(next_step),
                estimated_delivery = VALUES(estimated_delivery),
                status_history = VALUES(status_history),
                updated_at = CURRENT_TIMESTAMP
        ");
        
        $trackingId = bin2hex(random_bytes(16));
        
        $stmt->bind_param(
            'sssssssss',
            $trackingId,
            $trackingData['order_id'],
            $trackingData['tracking_number'],
            $trackingData['current_status'],
            $trackingData['current_location'],
            $trackingData['last_update'],
            $trackingData['next_step'],
            $trackingData['estimated_delivery'],
            $statusHistoryJson
        );
        
        return $stmt->execute();
    } catch (Exception $e) {
        error_log("배송 추적 저장 오류: " . $e->getMessage());
        return false;
    }
}

/**
 * 데이터 수집 로그 기록
 */
function logCollection($logType, $status, $message, $dataCount = 0, $executionTime = 0, $errorMessage = null) {
    try {
        $conn = connectIloGenDB();
        
        $stmt = $conn->prepare("
            INSERT INTO collection_logs (log_type, status, message, data_count, execution_time_ms, error_message)
            VALUES (?, ?, ?, ?, ?, ?)
        ");
        
        $stmt->bind_param('sssiss', $logType, $status, $message, $dataCount, $executionTime, $errorMessage);
        $stmt->execute();
    } catch (Exception $e) {
        error_log("로그 기록 오류: " . $e->getMessage());
    }
}

/**
 * 데이터베이스 통계 조회
 */
function getIloGenStats() {
    try {
        $conn = connectIloGenDB();
        
        $stats = [];
        
        // 주문 통계
        $orderResult = $conn->query("SELECT COUNT(*) as total FROM orders");
        $stats['total_orders'] = $orderResult->fetch_assoc()['total'] ?? 0;
        
        $deliveredResult = $conn->query("SELECT COUNT(*) as total FROM orders WHERE delivery_status = '배송완료'");
        $stats['delivered_orders'] = $deliveredResult->fetch_assoc()['total'] ?? 0;
        
        $pendingResult = $conn->query("SELECT COUNT(*) as total FROM orders WHERE delivery_status IN ('배송예정', '진행중')");
        $stats['pending_orders'] = $pendingResult->fetch_assoc()['total'] ?? 0;
        
        // 예약 통계
        $reservationResult = $conn->query("SELECT COUNT(*) as total FROM reservations");
        $stats['total_reservations'] = $reservationResult->fetch_assoc()['total'] ?? 0;
        
        // 배송 추적 통계
        $trackingResult = $conn->query("SELECT COUNT(*) as total FROM tracking");
        $stats['total_tracking'] = $trackingResult->fetch_assoc()['total'] ?? 0;
        
        // 최근 수집 로그
        $logResult = $conn->query("
            SELECT * FROM collection_logs 
            ORDER BY created_at DESC 
            LIMIT 5
        ");
        $stats['recent_logs'] = $logResult->fetch_all(MYSQLI_ASSOC);
        
        return [
            'success' => true,
            'stats' => $stats
        ];
    } catch (Exception $e) {
        return [
            'success' => false,
            'error' => $e->getMessage()
        ];
    }
}

// 초기 연결 테스트
if (php_sapi_name() === 'cli') {
    try {
        $conn = connectIloGenDB();
        echo "✅ ilogen 데이터베이스 연결 성공!\n";
        echo "📊 데이터베이스: ilogen_data\n";
        echo "📋 테이블:\n";
        echo "   - orders (주문)\n";
        echo "   - tracking (배송 추적)\n";
        echo "   - reservations (예약)\n";
        echo "   - sessions (로그인 세션)\n";
        echo "   - collection_logs (수집 로그)\n";
    } catch (Exception $e) {
        echo "❌ 연결 실패: " . $e->getMessage() . "\n";
    }
}
?>
