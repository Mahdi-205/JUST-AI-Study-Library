@echo off
cd /d "%~dp0"
node -v || goto end
if not exist node_modules\express call npm ci --no-fund --no-audit
if errorlevel 1 goto end
call npm start
:end
pause
