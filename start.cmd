@echo off
cd /d "%~dp0"

docker compose up -d --wait
if errorlevel 1 exit /b 1

call npm --prefix frontend start
exit /b %errorlevel%
