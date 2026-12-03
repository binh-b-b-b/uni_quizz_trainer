@echo off
setlocal
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
  echo Python virtual environment not found. Run: python -m venv venv
  pause
  exit /b 1
)

powershell -NoProfile -Command "if (Test-NetConnection -ComputerName 127.0.0.1 -Port 8006 -InformationLevel Quiet) { exit 0 } else { exit 1 }"
if not errorlevel 1 (
  start "" "http://127.0.0.1:8006"
  exit /b 0
)

start "QuizGen Server" /D "%~dp0" "%~dp0venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8006
powershell -NoProfile -Command "Start-Sleep -Seconds 2"
start "" "http://127.0.0.1:8006"