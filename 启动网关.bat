@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo.
echo ============================================================
echo    人机味网关 · 输出端闸门
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto NONODE

if not exist "话术样本.txt" goto NOBASE

for %%A in ("话术样本.txt") do set SIZE=%%~zA
if %SIZE% LSS 900 goto TOOSHORT

echo   [OK] Node 版本：
node -v
echo.
echo   基线文件：话术样本.txt（%SIZE% 字节）
echo   上游模型：https://api.deepseek.com
echo            要换，用记事本改本文件里的 UPSTREAM 那一行
echo.
echo   ------------------------------------------------------------
echo   启动后别关这个黑窗口。然后把客户端的地址改成：
echo.
echo        http://127.0.0.1:8787/v1
echo.
echo   原来的 key 照填。想停就按 Ctrl+C，或者直接关窗口。
echo   ------------------------------------------------------------
echo.
pause

set UPSTREAM=https://api.deepseek.com
node proxy.js --baseline "话术样本.txt" --upstream %UPSTREAM% --log "闸门日志.jsonl"

echo.
echo 网关已退出。
pause
exit /b 0

:NONODE
echo   [x] 这台电脑没装 Node.js
echo.
echo       1. 打开 https://nodejs.org
echo       2. 下左边那个 LTS 版，一路「下一步」装完
echo       3. 关掉这个窗口，重新双击本文件
echo.
pause
exit /b 1

:NOBASE
echo   [x] 缺 话术样本.txt
echo.
echo       用记事本打开这个文件夹里的「话术样本.txt」，
echo       把你以前写过的文字粘进去，存盘，再双击本文件。
echo.
pause
exit /b 1

:TOOSHORT
echo   [x] 话术样本.txt 太短了（%SIZE% 字节，看着不到 300 字）
echo.
echo       少于 300 字学不出你的写法。粘够 3000 字以上更稳。
echo.
pause
exit /b 1
