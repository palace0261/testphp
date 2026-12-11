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
    echo ERROR: Node.js was not found. Install Node.js and reopen this window.
    popd
    pause
    exit /b 1
)

echo Starting ilogen. Keep this window open.
echo Open http://localhost:3000 after the server starts.
echo Press Ctrl+C to stop.
echo.
node order_automation.js

echo.
echo ilogen has stopped. See the messages above for details.
popd
pause
