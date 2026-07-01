@echo off
chcp 65001 >nul
cd /d "%~dp0backend"

echo ================================================
echo   IELTS 口语陪练 - 启动中...
echo ================================================
echo.

:: Kill any existing process on port 8000
echo [1/3] 清理旧进程...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8000.*LISTENING" 2^>nul') do (
    taskkill /F /PID %%a >nul 2>&1
    echo   已终止 PID %%a
)
echo   完成

:: Add firewall rule (may need admin)
echo [2/3] 配置防火墙...
netsh advfirewall firewall add rule name="IELTS Speaking" dir=in action=allow protocol=TCP localport=8000 profile=private >nul 2>&1
if %errorlevel% equ 0 (
    echo   防火墙规则已添加
) else (
    echo   (防火墙规则添加失败，手机可能无法连接)
)

:: Kill old Electron if any
taskkill /F /IM "IELTS Speaking Practice.exe" >nul 2>&1
taskkill /F /IM "electron.exe" >nul 2>&1

:: Start backend
echo [3/3] 启动服务...
echo.
python -c "import socket; s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); s.connect(('8.8.8.8',80)); print(f'  电脑访问: http://127.0.0.1:8000'); print(f'  手机访问: http://{s.getsockname()[0]}:8000'); s.close()"
echo.
echo ================================================
python -m uvicorn main:app --host 0.0.0.0 --port 8000

pause
