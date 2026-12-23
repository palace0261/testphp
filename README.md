# PHP Sample App

## 스마트 콜백 로컬 실행

저장소 루트에서 PHP 서버를 실행합니다. Windows에서 PHP의 CA 인증서가 설정되지 않은
경우, 신뢰할 수 있는 최신 CA 번들을 지정해야 솔라피와 Flow에 HTTPS로 연결할 수
있습니다. 예를 들어 XAMPP CA 번들이 설치된 경우:

```powershell
php -d 'curl.cainfo=C:\xampp\apache\bin\curl-ca-bundle.crt' -d 'openssl.cafile=C:\xampp\apache\bin\curl-ca-bundle.crt' -S 127.0.0.1:8000 -t .
```

그 후 Live Server에서 `http://localhost:5500/as/as-smk/main.html`을 엽니다.
다른 환경에서는 설치된 최신 CA 번들의 실제 경로를 사용하세요.