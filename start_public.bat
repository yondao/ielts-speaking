@echo off
chcp 65001 >nul
cd /d "%~dp0backend"

echo ================================================
echo   IELTS 口语陪练 - 公网分享模式
echo ================================================
echo.

:: Kill old processes
echo [1/4] 清理旧进程...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8000.*LISTENING" 2^>nul') do (
    taskkill /F /PID %%a >nul 2>&1
)
echo   完成

:: Firewall
echo [2/4] 配置防火墙...
netsh advfirewall firewall add rule name="IELTS Speaking" dir=in action=allow protocol=TCP localport=8000 profile=private >nul 2>&1
echo   完成

:: Start backend in background
echo [3/4] 启动后端服务...
start /B python -m uvicorn main:app --host 0.0.0.0 --port 8000 > nul 2>&1
echo   后端已启动 (端口 8000)

:: Wait for backend to be ready
echo   等待服务就绪...
timeout /t 3 /nobreak >nul

:: Create public tunnel
echo [4/4] 创建公网隧道...
echo.
echo ================================================
echo   公网链接 (分享给朋友):
echo.
ssh -o StrictHostKeyChecking=no -R 80:localhost:8000 nokey@localhost.run 2>&1 | python -c "
import sys, re
for line in sys.stdin:
    match = re.search(r'https://[a-z0-9]+\.lhr\.life', line)
    if match:
        print(f'   {match.group()}')
        print()
        print('   手机/电脑浏览器直接打开这个链接即可！')
        print('   (你的电脑需要保持开机)')
        print('   按 Ctrl+C 停止分享')
        print()
    # Also pass through other important lines
    elif 'ERROR' in line.upper() or 'failed' in line.lower():
        print(f'   [错误] {line.strip()}')
"
echo ================================================
pause
