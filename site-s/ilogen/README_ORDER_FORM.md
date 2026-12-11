# 📦 ilogen 자동 주문 등록 시스템

ilogen의 **예약관리 → 주문등록/출력(단건)** 페이지에 **자동으로 주문을 등록**하는 시스템입니다.

## ✨ 기능

- ✅ **자동 로그인**: ilogen 자격증명으로 자동 로그인
- ✅ **메뉴 자동 이동**: 예약관리 → 주문등록/출력(단건) 페이지 자동 이동
- ✅ **폼 자동 채우기**: 수하인명, 전화번호, 주소 등 자동 입력
- ✅ **자동 저장**: 저장 버튼 자동 클릭
- ✅ **웹 UI**: 편리한 입력 폼
- ✅ **REST API**: 프로그래밍 방식 접근
- ✅ **MariaDB 저장**: 주문 정보 DB 저장

---

## 🚀 빠른 시작

### 1️⃣ 패키지 설치

```bash
cd C:\Users\SODA\Documents\GitHub\qwe\site-s\ilogen
npm install
```

### 2️⃣ 웹 UI에서 주문 등록

```
http://your-server/site-s/ilogen/ilogen_order_form.html
```

**또는 로컬 파일로:**
```
file:///C:/Users/SODA/Documents/GitHub/qwe/site-s/ilogen/ilogen_order_form.html
```

### 3️⃣ UI에서 정보 입력

- ilogen ID: `20354189`
- 비밀번호: `****`
- 수하인명: `홍길동`
- 전화번호: `010-1234-5678`
- 주소: `서울시 강남구 강남대로 123`
- 상품명: `전자제품`

### 4️⃣ "ilogen에 등록" 버튼 클릭

자동으로:
1. ilogen에 로그인
2. 예약관리 메뉴 이동
3. 주문등록/출력(단건) 페이지 이동
4. 입력값 자동 채우기
5. 저장 버튼 클릭

---

## 📋 입력 필드

### 필수 입력

| 필드 | 설명 | 예시 |
|------|------|------|
| ilogen ID | ilogen 로그인 ID | 20354189 |
| 비밀번호 | ilogen 로그인 비밀번호 | *** |
| 수하인명 | 배송받을 사람 이름 | 홍길동 |
| 전화번호 | 배송받을 사람 연락처 | 010-1234-5678 |
| 주소 | 배송받을 주소 | 서울시 강남구... |
| 상품명 | 배송할 상품명 | 전자제품 |

### 선택 입력

| 필드 | 설명 | 예시 |
|------|------|------|
| 주문 날짜 | 주문 날짜 (기본: 오늘) | 2026-11-12 |
| 주문번호 | 주문 ID (기본: 자동생성) | ORD-20261112-001 |
| 이메일 | 배송받을 사람 이메일 | test@example.com |
| 수량 | 상품 수량 (기본: 1) | 5 |
| 무게 | 상품 무게 (기본: 없음) | 2.5 |
| 특수요청 | 배송 시 특수 요청사항 | 조심히 배송... |

---

## 🔌 API 사용

### REST API 엔드포인트

```php
ilogen_submit_api.php
```

### 로그인 테스트

```bash
curl -X POST http://your-server/site-s/ilogen/ilogen_submit_api.php \
  -H "Content-Type: application/json" \
  -d '{
    "action": "test_login",
    "user_id": "20354189",
    "password": "your-password"
  }'
```

응답:
```json
{
  "success": true,
  "data": {
    "message": "ilogen 로그인 성공",
    "output": "..."
  }
}
```

### 주문 등록

```bash
curl -X POST http://your-server/site-s/ilogen/ilogen_submit_api.php \
  -H "Content-Type: application/json" \
  -d '{
    "action": "submit_order",
    "user_id": "20354189",
    "password": "your-password",
    "order_id": "ORD-20261112-001",
    "consignee_name": "홍길동",
    "consignee_phone": "010-1234-5678",
    "consignee_address": "서울시 강남구 강남대로 123",
    "product_info": "전자제품",
    "quantity": "1"
  }'
```

---

## 📁 파일 구조

```
ilogen/
├── ilogen_order_form.html      ← 웹 입력 폼
├── ilogen_submit_api.php       ← API 엔드포인트
├── ilogen_automation.js        ← Playwright 자동화 스크립트
├── db_ilogen.php              ← DB 연결 라이브러리
├── ilogenapi.php              ← 조회 API
├── ilogen_dashboard.html      ← 대시보드
├── package.json               ← Node.js 설정
├── README.md                  ← 이 파일
└── QUICK_START.md             ← 빠른 시작 가이드
```

---

## ⚙️ 환경 설정

### 데이터베이스 연결

기본값 (이미 설정됨):
- **호스트**: `svc.sel4.cloudtype.app:31446`
- **사용자**: `root`
- **비밀번호**: `palace0261@@`
- **데이터베이스**: `ilogen_data`

### ilogen 자격증명

UI에서 입력하거나, API 호출 시 전달합니다.

### 환경 변수 설정 (선택사항)

```powershell
$env:ILOGEN_USER_ID = '20354189'
$env:ILOGEN_PASSWORD = 'your-password'
```

---

## 🎯 작동 흐름

```
┌─────────────────┐
│  웹 UI 입력     │ ← 사용자가 정보 입력
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  API 전달       │ ← ilogen_submit_api.php
└────────┬────────┘
         │
         ▼
┌──────────────────────────┐
│ Node.js 스크립트 실행    │ ← ilogen_automation.js
│ (ilogen_automation.js)   │
└────────┬─────────────────┘
         │
         ▼
┌──────────────────────────┐
│ Playwright 브라우저 제어 │
│ 1. ilogen 로그인         │
│ 2. 메뉴 이동             │
│ 3. 폼 페이지 이동        │
│ 4. 정보 입력             │
│ 5. 저장 버튼 클릭        │
└────────┬─────────────────┘
         │
         ▼
┌──────────────────────┐
│  MariaDB 저장        │ ← 주문 정보 저장
└──────────────────────┘
```

---

## 🐛 문제 해결

### Q: "Chrome을 찾을 수 없음" 오류

A: Playwright chromium 재설치
```bash
npm install
npx playwright install chrome
```

### Q: ilogen에 로그인이 안 됨

A:
1. ilogen ID와 비밀번호 확인
2. ilogen 로그인 페이지 구조 확인 (DOM 구조가 변경되었을 수 있음)
3. `ilogen_automation.js`의 로그인 부분 수정 필요

### Q: 폼 필드를 찾을 수 없음

A:
ilogen 사이트의 HTML 구조가 변경되었을 수 있습니다.
`ilogen_automation.js`의 `fillField()` 함수를 실제 ilogen 페이지 구조에 맞게 조정하세요.

### Q: 저장이 안 됨

A:
1. 모든 필수 필드가 입력되었는지 확인
2. ilogen 사이트의 유효성 검사 규칙 확인
3. 브라우저 개발자 도구(F12)로 ilogen 페이지의 실제 form 구조 확인

---

## 📊 데이터베이스

### 저장되는 정보

```sql
-- orders 테이블에 저장
INSERT INTO orders (
    order_id,           -- 주문 ID
    order_date,         -- 주문 날짜
    status,             -- 상태 (ilogen 등록 완료)
    consignee_name,     -- 수하인명
    consignee_phone,    -- 전화번호
    consignee_address,  -- 주소
    consignee_email,    -- 이메일
    product_info,       -- 상품명
    quantity,           -- 수량
    weight,             -- 무게
    memo,               -- 메모
    delivery_status     -- 배송 상태
) VALUES (...)
```

---

## 🔐 보안 주의사항

⚠️ **프로덕션 배포 전에 확인하세요:**

1. **비밀번호 보안**
   - 비밀번호를 소스 코드에 저장하지 마세요
   - 환경 변수 또는 보안 저장소 사용

2. **API 인증**
   - ilogen_submit_api.php에 인증 토큰 추가 필요
   - 특정 IP에서만 허용하도록 설정

3. **HTTPS 사용**
   - 웹 UI는 HTTPS로 운영
   - 민감한 정보는 암호화된 연결로 전송

4. **접근 제어**
   - 대시보드 및 API에 접근 권한 설정

---

## 📞 지원

문제 발생 시:

1. **웹 UI에서 "로그인 테스트" 버튼 사용**
   - ilogen 로그인이 정상인지 확인

2. **브라우저 개발자 도구 (F12) 확인**
   - Network 탭에서 API 요청 확인
   - Console 탭에서 에러 메시지 확인

3. **Node.js 콘솔 출력 확인**
   - Playwright 작동 로그 확인

4. **데이터베이스 확인**
   - 주문이 `orders` 테이블에 저장되었는지 확인

---

## 📝 라이선스

Internal Use Only - Palace0261

---

**Happy Automation! 🚀**
