
@echo off
TITLE StreamFX Live Launcher
color 0A

echo ===================================================
echo             STREAMFX LIVE LAUNCHER
echo ===================================================
echo.

:: 1. Move to the folder containing this BAT file
cd /d "%~dp0"

:: 2. Check Node.js is installed
echo [INFO] Checking Node.js...

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Node.js is not installed or not in your PATH!
    echo Install Node.js from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

node --version
echo.

:: 3. Check dependencies
if not exist "node_modules\" (
    echo [INFO] Installing StreamFX dependencies...
    call npm install

    if errorlevel 1 (
        echo.
        echo [ERROR] Dependency installation failed!
        pause
        exit /b 1
    )
)

:: 4. Stop any existing server using port 3000
echo [INFO] Checking port 3000...

for /f "tokens=5" %%P in ('netstat -ano ^| findstr LISTENING ^| findstr ":3000 "') do (
    if not "%%P"=="0" (
        echo [INFO] Stopping existing process %%P...
        taskkill /F /PID %%P >nul 2>nul
    )
)

timeout /t 2 /nobreak >nul

:: 5. Open dashboard and overlay
echo.
echo [INFO] Opening StreamFX Live Dashboard...
start "" "http://localhost:3000"

timeout /t 2 /nobreak >nul

echo [INFO] Opening StreamFX Live Overlay...
start "" "http://localhost:3000/overlay.html"

:: 6. Start server
echo.
echo ===================================================
echo          STREAMFX LIVE IS STARTING
echo ===================================================
echo.
echo Dashboard: http://localhost:3000
echo Overlay:   http://localhost:3000/overlay.html
echo.
echo Keep this window open while streaming.
echo Press Ctrl+C to stop StreamFX Live.
echo ===================================================
echo.

node server.js

:: 7. Show error if server exits
echo.
echo ===================================================
echo [WARNING] StreamFX server has stopped!
echo ===================================================
echo.
echo Check the error displayed above.
echo.
pause
