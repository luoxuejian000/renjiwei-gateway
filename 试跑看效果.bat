@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo.
echo ============================================================
echo    先看效果：不联网、不用 key、不花钱
echo ============================================================
echo.
echo   拿仓库里两位作者的真实文章当例子：
echo     基线（"你"）= 阮一峰的技术随笔
echo     待判        = 鲁迅的小说
echo.
echo   这两份本来就不是一个人写的，闸门应该判它不合格。
echo   你看到的就是网关接在模型后面时会做的判断。
echo.
pause

where node >nul 2>nul
if errorlevel 1 goto NONODE

node gateway.js --baseline "校准语料\阮一峰\周刊371.txt" --input "校准语料\鲁迅\呐喊04.txt"

echo.
echo ============================================================
echo   上面那些数字就是你的"区间"和这段的实测值。
echo   想看真正接在模型前面（自动打回重发），双击「启动网关.bat」。
echo ============================================================
echo.
pause
exit /b 0

:NONODE
echo   [x] 这台电脑没装 Node.js
echo       打开 https://nodejs.org 下 LTS 版，一路下一步装完再来。
echo.
pause
exit /b 1
