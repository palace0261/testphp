@echo off
setlocal
pushd "%~dp0"
if errorlevel 1 (
    echo ERROR: Cannot open the ilogen folder.
    pause
    exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js was not found.
    popd
    pause
    exit /b 1
)
echo Invoice dashboard: http://127.0.0.1:3219/
echo Network dashboard: http://192.168.0.55:3219/
echo Log in to ilogen in the opened Chrome window and keep it open.
node invoice_server.js
echo Invoice collector stopped. See the messages above.
popd
pause
