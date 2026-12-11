# 🚀 ilogen 시스템 - 5분 시작 가이드

ilogen 배송 데이터 수집 및 모니터링을 **5분 안에** 시작합니다!

---

## ⚡ Step 1️⃣: 패키지 설치 (1분)

PowerShell에서:

```powershell
cd C:\Users\SODA\Documents\GitHub\qwe\site-s\ilogen
npm install
```

✅ **완료**: `node_modules` 폴더가 생성됩니다

---

## 🔐 Step 2️⃣: 로그인 정보 설정

### 옵션 A: 환경 변수 (권장)

```powershell
$env:ILOGEN_USER_ID = '20354189'
$env:ILOGEN_PASSWORD = 'your-password'
```

### 옵션 B: 파일에서 수정

`collector.js` 5-6줄:
```javascript
const ILOGEN_USER_ID = '20354189';
const ILOGEN_PASSWORD = 'your-password';
```

---

## 📊 Step 3️⃣: 데이터 수집 시작 (1분)

### 1회만 수집

```powershell
npm run ilogen:once
```

**출력 예시:**
```
🚀 ilogen 데이터 수집 시작
👤 User ID: 20354189
🔗 URL: https://logis.ilogen.com/common/html/main.html
📱 ilogen 페이지 열기...
✅ ilogen 페이지 로드 완료
📋 주문 정보 추출 중...
✅ 5개의 주문 정보가 저장되었습니다
⏱️  실행 시간: 3245ms
✨ 수집 완료!
```

### 자동 반복 수집 (권장)

```powershell
npm run ilogen:watch
```

**특징:**
- Chrome이 백그라운드에서 실행
- 5초마다 자동으로 데이터 수집
- PowerShell 창은 열어둔 채로
- 중단하려면 `Ctrl + C`

---

## 👀 Step 4️⃣: 대시보드에서 확인 (1분)

### 브라우저에서 열기

```
http://your-server/site-s/ilogen/ilogen_dashboard.html
```

또는 로컬 파일로 열기:
```
file:///C:/Users/SODA/Documents/GitHub/qwe/site-s/ilogen/ilogen_dashboard.html
```

### 대시보드 기능

| 섹션 | 설명 |
|------|------|
| 📊 대시보드 카드 | 주문/배송 통계 실시간 표시 |
| 🔐 로그인 | ilogen 로그인 상태 확인 및 로그인 |
| 📋 주문 조회 | 모든 주문 목록 (필터 가능) |
| 🚚 배송 추적 | 배송 현황 실시간 추적 |
| 📝 수집 로그 | 자동 수집 로그 확인 |

---

## 🎯 주요 기능 한눈에

### 1️⃣ 자동 로그인

```
ilogen ID + 비밀번호 → 자동 로그인 → 데이터 수집
```

### 2️⃣ 주문 정보 수집

```
주문ID | 고객명 | 수하인명 | 상태 | 배송현황 → DB 저장
```

### 3️⃣ 배송 추적

```
배송번호 | 위치 | 상태 | 예상배송일 → 실시간 모니터링
```

### 4️⃣ API 접근

```bash
# 주문 조회
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_orders"

# 배송 추적
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_tracking"

# 통계
curl "http://your-server/site-s/ilogen/ilogenapi.php?action=get_stats"
```

---

## 📱 실행 방식 비교

| 방식 | 명령어 | Chrome | PowerShell | 특징 |
|------|--------|--------|-----------|------|
| **1회** | `npm run ilogen:once` | 닫힘 | 유지 | 빠른 테스트 |
| **반복** | `npm run ilogen:watch` | 백그라운드 | 유지 | 지속적 모니터링 |

---

## 🌍 API 예제

### 로그인 상태 확인

```bash
curl "http://localhost/site-s/ilogen/ilogenapi.php?action=get_login_status" | jq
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

### 주문 조회 (배송중만)

```bash
curl "http://localhost/site-s/ilogen/ilogenapi.php?action=get_orders&delivery_status=배송중" | jq '.data.orders[] | {order_id, customer_name, delivery_status}'
```

### 최근 로그

```bash
curl "http://localhost/site-s/ilogen/ilogenapi.php?action=get_collection_logs&limit=10" | jq '.data.logs[] | {log_type, status, message, created_at}'
```

---

## ⚙️ 환경 변수 전체 설정

```powershell
# ilogen 설정
$env:ILOGEN_USER_ID = '20354189'
$env:ILOGEN_PASSWORD = 'your-password'

# MariaDB 설정 (선택사항 - 기본값 사용 중)
$env:FLOW_DB_HOST = 'svc.sel4.cloudtype.app'
$env:FLOW_DB_PORT = '31446'
$env:FLOW_DB_USER = 'root'
$env:FLOW_DB_PASSWORD = 'palace0261@@'

# 이제 실행
npm run ilogen:watch
```

---

## ✅ 체크리스트

- [ ] npm install 완료
- [ ] ilogen 로그인 정보 설정
- [ ] npm run ilogen:once로 1회 수집 테스트
- [ ] 데이터가 저장되었는지 확인
- [ ] 웹 대시보드 접속 확인
- [ ] npm run ilogen:watch로 자동 수집 시작

---

## 🐛 빠른 문제 해결

### Chrome이 안 열려요
```bash
npm install
npx playwright install chrome
```

### DB 연결 오류
```bash
php -f db_ilogen.php
```

### 데이터가 없어요
1. 실제 ilogen에 로그인했는지 확인
2. 순서 정보가 있는지 확인
3. 수집 로그 확인 (대시보드 > 수집 로그)

---

## 📞 다음 단계

1. **프로덕션 배포**: HTTPS 설정 + 인증 추가
2. **자동 스케줄**: Windows 스케줄러 또는 cron 설정
3. **데이터 분석**: 수집된 데이터로 리포트 생성
4. **알림 설정**: 배송 상태 변경 시 알림

---

**이제 시작할 준비가 되었습니다! 🚀**

PowerShell에서 지금 바로 실행하세요:
```powershell
cd C:\Users\SODA\Documents\GitHub\qwe\site-s\ilogen
npm install
npm run ilogen:watch
```

Happy shipping! 📦✨
