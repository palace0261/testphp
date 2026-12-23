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

배포 주소는 HTTPS를 내부 HTTP로 전달하는 Cloudtype 프록시 환경을 위해
`site-s/solapi-kas/config.php`의 허용 출처에 등록되어 있습니다. 배포 도메인을
변경하면 해당 설정도 함께 변경해야 합니다.

스마트 콜백의 소비자·사업자 발송은 각각 별도의 솔라피 채널을 사용하며, 같은
템플릿과 Flow 채팅 설정을 사용합니다. 두 폼의 템플릿 변수 기본값은 이름 `고객`,
URL `sodamedia.co.kr`입니다.