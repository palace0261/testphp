# 솔라피 결과 웹훅

솔라피 `SINGLE-REPORT`를 받아 MySQL/MariaDB에 저장하고, 실패 건만 Flow 채팅방에 알립니다. ERP·로젠 대시보드는 공개하지 않습니다. 이 폴더는 기존 로젠 발송 코드를 변경하지 않으므로 송장번호를 알 수 없으며, 메시지 ID와 수신번호 및 실패 사유를 표시합니다. 웹훅 등록 이후 수신한 결과만 저장합니다.

## 클라우드타입 설정

1. PHP 8.1 이상과 `pdo_mysql`, `curl`, `mbstring`, `openssl` 확장, HTTPS 도메인, 영구 MySQL/MariaDB를 준비합니다. DB 접속 정보를 소스에 넣지 않습니다.
2. `schema.sql`을 해당 DB에서 **한 번 실행**합니다. 기존 테이블을 삭제하지 않습니다.
3. 이 폴더의 `common.php`, `webhook.php`, `index.php`를 PHP 웹서비스에 같은 폴더로 업로드합니다. `schema.sql`은 DB 설정용이고 `tests`와 이 문서는 서비스에 업로드할 필요가 없습니다.
4. 서비스 환경변수를 설정하고 서비스를 재시작합니다. DB 접속 정보와 Flow 작성자·채팅방은 아래 기본값이 코드에 입력되어 있으므로 변경할 때만 환경변수로 설정합니다. 빈 값으로 설정하면 기본값 대신 설정 오류가 발생합니다.

| 환경변수 | 값 |
| --- | --- |
| `SOLAPI_DB_HOST` | 기본값 `svc.sel3.cloudtype.app` |
| `SOLAPI_DB_PORT` | 기본값 `32013` |
| `SOLAPI_DB_NAME` | 기본값 `sodabase` |
| `SOLAPI_DB_USER` | 기본값 `sodabase` |
| `SOLAPI_DB_PASSWORD` | DB 비밀번호. 클라우드타입 시크릿 `maria-soda-db-user-password` 연결 |
| `SOLAPI_WEBHOOK_SECRET` | 새로 생성한 웹훅 시크릿. 솔라피에도 동일한 값 등록 |
| `SOLAPI_FLOW_API_KEY` | Flow API 키. `flowapistage`가 Flow API 키 시크릿이면 연결 |
| `SOLAPI_FLOW_REGISTER_ID` | 기본값 `stage516@naver.com` (해당 API 키로 메시지 작성 권한 필요) |
| `SOLAPI_FLOW_ROOM_ID` | 기본값 `4410799` |
| `SOLAPI_ADMIN_PASSWORD_HASH` | 관리 페이지 비밀번호의 PHP `password_hash` 결과 |

클라우드타입에서는 DB 시크릿의 이름을 PHP 환경변수 이름으로 쓰는 것이 아닙니다. 서비스 배포 설정의 환경변수 `SOLAPI_DB_PASSWORD`에 시크릿 `maria-soda-db-user-password`를 연결한 뒤 다시 배포하세요. `.env`를 웹서비스의 공개 폴더나 Git에 올리지 마세요.

### Windows 로컬 테스트

Windows 로컬 Apache에서 `localhost`로 실행할 때는 이 폴더의 `.env`를 읽습니다. `.htaccess`가 파일 접근을 차단하며, 반드시 `http://localhost/qwe/site-s/solapi-webhook/.env`가 403을 반환하는지 확인하세요. Apache 설정에 따라 차단되지 않을 수 있습니다. `.env`는 Git이나 클라우드 서버에 업로드하지 마세요. 프로젝트 루트에 Composer 의존성의 `vendor/autoload.php`가 필요합니다. 이미 설정된 프로세스 환경변수는 `.env`보다 우선합니다. 다른 환경에서 파일을 사용하려면 웹 문서 루트 밖의 경로를 환경변수 솔라피 발송 결과
Missing environment variable: SOLAPI_DB_PASSWORD

관리자 비밀번호 
 로그인`SOLAPI_ENV_FILE`로 지정하세요.

`.env`에 실제 DB 비밀번호, Flow API 키, 웹훅 시크릿과 관리자 비밀번호 해시를 직접 입력해야 합니다. 빈 값으로는 DB나 외부 연동을 테스트할 수 없습니다. 웹훅은 공개 HTTPS 주소로 등록해야 하므로 로컬 웹페이지만 열어서는 솔라피 웹훅을 받을 수 없습니다.

웹훅 시크릿은 충분히 긴 무작위 문자열을 사용합니다. 예를 들어 로컬에서 `php -r "echo bin2hex(random_bytes(32)), PHP_EOL;"`로 생성합니다. 관리 비밀번호 해시는 로컬에서 `php -r "echo password_hash(trim(fgets(STDIN)), PASSWORD_DEFAULT), PHP_EOL;"`를 실행한 뒤 비밀번호를 입력해 생성합니다. 입력값은 터미널에 표시되니 주변에 노출되지 않도록 주의하세요. 해시와 비밀값은 Git이나 웹 공개 파일에 넣지 마세요.

5. 솔라피 콘솔 Webhooks에 HTTPS 주소 `https://도메인/solapi-webhook/webhook.php`와 이벤트 `SINGLE-REPORT`, 위 시크릿을 등록합니다. 실제 URL은 배포 시 폴더 위치에 따라 달라집니다.
6. `https://도메인/solapi-webhook/index.php`에서 관리자 비밀번호로 로그인해 수신 및 Flow 알림 상태를 확인합니다. 접근 가능한 사용자에게 수신번호가 보이므로 가능한 경우 추가로 IP/VPN 접근을 제한하세요. 로그인 제한은 서버가 보는 접속 IP 기준이므로 프록시 뒤에서 여러 사용자가 같은 IP로 보일 수 있습니다.
7. 실 발송 전 테스트 알림톡으로 성공과 실패 웹훅, 실패 시 지정 채팅방 알림을 확인하세요.

## 동작 및 주의

- 요청 원문에 대한 `X-Solapi-Signature`와 5분 이내 서명 시각을 검증합니다. 솔라피에 등록한 시크릿과 환경변수가 다르면 거부합니다. 서버 시각 동기화가 필요합니다.
- 배열의 각 메시지 ID를 중복 저장하지 않습니다. `2000` 접수와 `3000` 처리 중은 실패로 취급하지 않고, 이후 최종 리포트로 갱신합니다. `4000`은 성공, 그 외 코드는 실패로 표시합니다. 이미 저장한 최종 리포트의 같은 메시지 ID는 재수신해도 덮어쓰거나 재알림하지 않습니다.
- 한 번의 웹훅에 여러 실패가 있으면 Flow 알림 하나로 묶습니다. 처음 10건만 상세 표시하고 나머지는 건수로 표시하며, 전체 결과는 관리 페이지에 저장됩니다.
- 저장 후 Flow 알림을 한 번 시도합니다. Flow 연결 오류나 타임아웃은 **결과 불명**이며 자동 재전송하지 않습니다. 설정 오류·서버 중단 등으로 대기/전송 중 상태가 남을 수도 있습니다. 관리 페이지에서 Flow 채팅의 중복 여부를 직접 확인한 후 수동 재전송하세요. 전송 중 상태는 5분 후에만 수동 재전송할 수 있습니다.
- 알림 전송 실패와 솔라피 메시지 발송 실패는 별개입니다. 알림 재전송은 Flow 메시지만 다시 보내며 솔라피 알림톡을 재발송하지 않습니다.
- 웹훅 데이터 저장 실패에는 HTTP 500을 반환하여 솔라피의 재시도에 맡깁니다. 최종 수신 결과가 누락되거나 상태가 불명확하면 솔라피 발송 내역에서 확인하세요. Flow 전송 결과를 저장하기 전에 프로세스가 중단되면 실제 발송 여부가 불명일 수 있습니다.
- 서비스가 5초 이내에 응답할 수 있어야 합니다. Flow 호출 제한은 2.5초이며 DB 연결·처리에도 시간이 필요합니다. DB에 가까운 환경에서 실제 응답 시간을 확인하세요.

로컬 단위 테스트: `php tests/test.php`. PHP 구문 검사: `php -l webhook.php`, `php -l common.php`, `php -l index.php`.

솔라피 공식 문서: https://solapi.com/developers/api/webhook
