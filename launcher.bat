
@echo off
TITLE StreamFX Live Launcher
color 0A

cd /d "%~dp0"

echo ===================================================
echo             STREAMFX LIVE LAUNCHER
echo ===================================================
echo.

echo [INFO] Checking Node.js...
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

node --version
echo.

if not exist "node_modules\" (
    echo [INFO] Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Dependency installation failed.
        pause
        exit /b 1
    )
)

echo [INFO] Checking port 3000...
curl -s -o nul http://localhost:3000/

if not errorlevel 1 (
    echo [WARNING] StreamFX is already running on port 3000.
    echo [INFO] Opening dashboard and overlay...
    start "" "http://localhost:3000"
    start "" "http://localhost:3000/overlay.html"
    echo.
    echo Close this launcher window when finished.
    pause
    exit /b 0
)

echo.
echo ===================================================
echo          STREAMFX LIVE IS STARTING
echo ===================================================
echo.
echo Dashboard: http://localhost:3000
echo Overlay:   http://localhost:3000/overlay.html
echo.
echo Opening the browser once the server is ready...
echo Keep this window open while streaming.
echo Press Ctrl+C to stop StreamFX Live.
echo ===================================================
echo.

start "" /B cmd /c "timeout /t 4 /nobreak >nul & start "" "http://localhost:3000" & start "" "http://localhost:3000/overlay.html""

node server.js

echo.
echo [WARNING] StreamFX server has stopped.
pause
