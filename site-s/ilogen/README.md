# 📦 ilogen 배송 관리 시스템

ilogen 로그인 및 배송 데이터 수집, 자동 모니터링 시스템입니다.

## 로젠 송장 수집

`start_invoices.bat`을 실행하고 별도로 열린 Chrome에서 로젠에 로그인한 뒤 창을 유지합니다.
`http://127.0.0.1:3219/` 또는 같은 네트워크의 `http://192.168.0.55:3219/`에서 수집 상태와 송장을 확인합니다. Flow Chat 화면에서도 대시보드를 열 수 있습니다.
네트워크 접속은 인증이나 암호화 없이 수하인 개인정보를 표시합니다. 신뢰할 수 있는 네트워크에서만 실행하고 Windows 방화벽에서 접근을 제한하세요. 다른 PC에서 접속되지 않으면 IP 주소와 방화벽의 TCP 3219 허용 여부를 확인하세요.
이 수집기는 Node.js 24 이상이 필요하며, 기존 로젠 주문 등록 창과 별도로 실행됩니다.

시작 직후와 이후 10분마다 한국 시간 기준 당일의 주문실적 전체를 조회합니다. 신규 운송장번호는 상세창의 수하인명, 연락처, 주소와 함께 최초 한 번만 저장하며, 대시보드에서 수정하거나 로젠에 변경사항을 전송하지 않습니다. 이 PC의 `%LOCALAPPDATA%\ilogen-invoices\invoices.sqlite`에 저장되므로 다른 PC와 자동 공유되지 않습니다.
대시보드의 **지금 수집** 버튼으로도 조회할 수 있습니다. 수집 중에는 중복 실행할 수 없으며 수동 수집은 정기 조회 시간을 변경하지 않습니다.
송장 목록은 한국 시간 기준 금일 조회일이 기본이며 금주(월요일~일요일), 금월 또는 지정한 날짜를 선택할 수 있습니다. 운송장번호, 수하인, 연락처, 주소로 검색할 수 있으며, 필터 변경으로 목록에서 숨겨진 송장은 선택이 해제됩니다.
**선택 삭제**는 원본 송장을 지우지 않고 휴지통으로 옮깁니다. 휴지통에서 선택하여 복구할 수 있으며 이동 상태는 재시작 후에도 유지됩니다. 휴지통은 기본적으로 전체 날짜를 표시합니다.
송장을 선택하면 **Flow 전송 미리보기**가 표시되며, **Flow전송**은 미리보기 그대로 하나의 채팅 메시지로 보냅니다. 같은 수하인·연락처·주소의 송장번호는 한 수하인 아래에 표시합니다. **카톡전송**은 송장별로 각각 알림톡을 접수하고, 한 번에 선택한 송장 중 같은 수하인·연락처·주소의 요청은 최소 1분 간격으로 보냅니다. 별도의 전송 작업 간에는 이 간격을 적용하지 않습니다. 전화번호의 기호와 수하인·주소의 앞뒤 및 연속 공백은 비교 시 정규화합니다. 택배사는 로젠으로 고정되며 한 번에 최대 100건을 선택할 수 있습니다. 카톡 전송 중에는 수집기를 켜 두세요. 수집기가 종료되면 아직 요청하지 않은 송장은 중단되며 자동 재개되지 않으므로 전송 상태를 확인한 후 다시 선택해야 합니다.
`site-s/ilogen/.env`의 `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_PF_ID`(KA01PF로 시작하는 개별 채널 ID), `SOLAPI_TEMPLATE_ID`, `FLOW_API_KEY`, `FLOW_API_ID`, `ROOM_SRNO`를 사용합니다. `.env`를 수정한 뒤 수집기를 재시작하고 Git에 추가하지 마세요. 솔라피 템플릿은 `#{수령인명}`, `#{택배사}`, `#{송장번호}` 변수를 사용해야 합니다. 알림톡 실패 시 SMS 대체 발송은 하지 않습니다.
송장별 카카오 접수와 Flow 전송 결과를 저장해 표시합니다. 솔라피의 접수 성공은 실제 수신 완료를 뜻하지 않습니다. 기존 성공 이력이나 확인되지 않은 결과가 있는 송장은 재전송 여부를 확인하며, 결과를 확인할 수 없는 경우 재전송하기 전에 솔라피 또는 Flow의 발송 내역을 확인하세요. 네트워크 접속에는 인증이 없으므로 네트워크의 다른 사용자도 발송을 요청할 수 있습니다.
수집기나 PC가 꺼져 있거나 로그인되지 않으면 수집하지 못합니다. 목록 전체를 확인할 수 없거나 상세정보가 마스킹된 경우 수집을 중단하고 오류를 표시합니다. 조회 범위가 당일이므로 놓친 지난 날짜는 자동으로 소급하지 않습니다. 실제 로젠 계정의 화면과 로그인 상태에서 동작을 확인해야 합니다.

## ✨ 기능

- ✅ **자동 로그인**: ilogen 자격증명 저장 및 자동 로그인
- ✅ **주문 정보 수집**: 예약, 주문등록, 출력 정보 자동 수집
- ✅ **배송 추적**: 배송 현황 실시간 추적
- ✅ **웹 대시보드**: 현황 모니터링 UI
- ✅ **REST API**: 프로그래밍 방식의 데이터 접근
- ✅ **자동 저장**: MariaDB에 자동 저장
- ✅ **로그 기록**: 모든 작업 로그 기록

---

## 🚀 빠른 시작

### 1️⃣ 패키지 설치

```bash
cd C:\Users\SODA\Documents\GitHub\qwe\site-s\ilogen
npm install
```

### 2️⃣ 데이터 수집 (1회)

```bash
npm run ilogen:once
```

### 3️⃣ 자동 수집 (반복)

```bash
npm run ilogen:watch
```

Chrome이 자동으로 열리고, 5초마다 계속 수집합니다.

**중단하려면**: `Ctrl + C`

---

## 💻 웹 대시보드

### 접속 URL

```
http://your-server/site-s/ilogen/ilogen_dashboard.html
```

### 기능

- 📊 주문 통계 (전체/완료/진행중)
- 📋 주문 조회 (필터링 가능)
- 🚚 배송 추적 현황
- 🔐 로그인 상태 확인
- 📝 수집 로그 조회
- 🔄 실시간 새로고침

---

## 🔌 REST API

모든 API는 `ilogenapi.php`를 통해 접근합니다.

### 로그인 상태 확인

```bash
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_login_status"
```

응답:
```json
{
  "success": true,
  "data": {
    "is_logged_in": true,
    "user_id": "20354189",
    "login_time": "2026-11-12 17:07:00"
  }
}
```

### 주문 조회

```bash
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_orders&limit=50&status=진행중"
```

### 배송 추적 조회

```bash
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_tracking&limit=50"
```

### 통계 조회

```bash
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_stats"
```

### 수집 로그 조회

```bash
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_collection_logs&log_type=order"
```

---

## 📊 데이터베이스 구조

### 테이블: `orders`

| 필드 | 타입 | 설명 |
|------|------|------|
| order_id | VARCHAR | 주문 ID (PK) |
| order_date | DATE | 주문 날짜 |
| status | VARCHAR | 주문 상태 |
| customer_name | VARCHAR | 고객명 |
| consignee_name | VARCHAR | 수하인명 |
| delivery_status | VARCHAR | 배송 상태 |
| tracking_number | VARCHAR | 추적 번호 |

### 테이블: `tracking`

| 필드 | 타입 | 설명 |
|------|------|------|
| tracking_id | VARCHAR | 추적 ID (PK) |
| order_id | VARCHAR | 주문 ID (FK) |
| current_status | VARCHAR | 현재 상태 |
| current_location | VARCHAR | 현재 위치 |
| estimated_delivery | DATE | 예상 배송일 |

### 테이블: `sessions`

| 필드 | 타입 | 설명 |
|------|------|------|
| session_id | VARCHAR | 세션 ID (PK) |
| user_id | VARCHAR | 사용자 ID |
| login_time | DATETIME | 로그인 시간 |
| status | VARCHAR | 세션 상태 |

### 테이블: `collection_logs`

| 필드 | 타입 | 설명 |
|------|------|------|
| log_type | VARCHAR | 로그 타입 (login/order/tracking) |
| status | VARCHAR | 상태 (success/error/warning) |
| message | TEXT | 메시지 |
| data_count | INT | 수집 건수 |
| execution_time_ms | INT | 실행 시간 |

---

## ⚙️ 환경 설정

### 데이터베이스 연결

기본값:
- **호스트**: `svc.sel4.cloudtype.app:31446`
- **사용자**: `root`
- **비밀번호**: `palace0261@@`
- **데이터베이스**: `ilogen_data`

환경 변수로 변경 가능:

```powershell
$env:FLOW_DB_HOST = 'your-host'
$env:FLOW_DB_PORT = '3306'
$env:FLOW_DB_USER = 'your-user'
$env:FLOW_DB_PASSWORD = 'your-password'
```

### ilogen 자격증명

환경 변수 설정:

```powershell
$env:ILOGEN_USER_ID = '20354189'
$env:ILOGEN_PASSWORD = 'your-password'
```

또는 `collector.js`에서 직접 수정:
```javascript
const ILOGEN_USER_ID = '20354189';
const ILOGEN_PASSWORD = 'your-password';
```

---

## 🐛 문제 해결

### Q: "Chrome을 찾을 수 없음" 오류

A: Playwright chromium 재설치
```bash
npm install
npx playwright install chrome
```

### Q: 데이터베이스 연결 오류

A: 연결 정보 확인
```bash
# PHP에서 연결 테스트
php -f db_ilogen.php

# API에서 테스트
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=test_connection"
```

### Q: 데이터가 저장되지 않음

A:
1. 로그인이 정상적으로 되었는지 확인
2. 브라우저 프로필 삭제 후 재시작
```bash
# 프로필 위치 (Windows)
%LOCALAPPDATA%\ilogen-collector\browser-profile
```

### Q: DOM 구조 파싱 오류

A: `collector.js`의 `extractOrderInfo()` 함수를 실제 ilogen 페이지 구조에 맞게 수정

---

## 📋 파일 구조

```
ilogen/
├── collector.js              # Playwright 수집 스크립트
├── db_ilogen.php            # 데이터베이스 연결 라이브러리
├── ilogenapi.php            # REST API 엔드포인트
├── ilogen_dashboard.html    # 웹 대시보드 UI
├── package.json             # Node.js 의존성
└── README.md                # 이 파일
```

---

## 🔐 보안 고려사항

⚠️ **중요**: 프로덕션 환경에서 다음을 반드시 확인하세요:

1. **비밀번호 저장 금지**: 환경 변수나 `.env` 파일 사용
2. **HTTPS 필수**: 웹 대시보드는 HTTPS로 운영
3. **인증 추가**: API 엔드포인트에 인증 토큰 추가 필요
4. **접근 제어**: 웹 대시보드 접근 제한 설정

---

## 📞 지원

문제 발생 시:
1. README 문제 해결 섹션 확인
2. 로그 확인: 웹 대시보드의 "수집 로그" 섹션
3. 데이터베이스 로그 확인: `collection_logs` 테이블

---

## 📝 라이선스

Internal Use Only - Palace0261

---

**Happy Logistics! 📦✨**
