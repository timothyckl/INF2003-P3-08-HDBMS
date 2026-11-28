@echo off
cd /d "%~dp0"

docker compose up -d --wait
if errorlevel 1 exit /b 1

set "HDBMS_OPEN_BROWSER=1"
call npm --prefix frontend start
exit /b %errorlevel%
