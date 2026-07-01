@echo off
chcp 65001 >nul
echo ================================================
echo   开放防火墙端口 8000 (需要管理员权限)
echo ================================================
echo.
netsh advfirewall firewall add rule name="IELTS Speaking" dir=in action=allow protocol=TCP localport=8000 profile=private
if %errorlevel% equ 0 (
    echo [成功] 防火墙规则已添加，手机可以访问了！
) else (
    echo [失败] 请右键此文件 - 以管理员身份运行
)
echo.
pause
