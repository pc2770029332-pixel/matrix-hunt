@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title 矩阵追猎：零号协议 v3.1.0 - 本地服务器

cd /d "%~dp0" || (
  echo [错误] 无法进入脚本所在目录。
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [错误] 未检测到 Node.js。
  echo 请先安装 Node.js 18 或更高版本（推荐 22 LTS）：https://nodejs.org/
  echo 安装完成后重新双击本文件即可。
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%a in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%a"
if !NODE_MAJOR! LSS 18 (
  echo [错误] 当前 Node.js 版本过低，请升级至 Node.js 18 或更高版本（推荐 22 LTS）。
  node -v
  pause
  exit /b 1
)

if "%PORT%"=="" set "PORT=4173"

echo ============================================================
echo   矩阵追猎：零号协议 v3.1.0（正后方 TPS · 360° 超广角 · Boss 重做）
echo ============================================================
echo.
echo   游戏地址：  http://127.0.0.1:%PORT%/
echo   视觉设定页：http://127.0.0.1:%PORT%/concept.html
echo   停止服务：  直接关闭本窗口，或按 Ctrl+C
echo.

start "" /b cmd /c "timeout /t 1 /nobreak >nul && start http://127.0.0.1:%PORT%/"

node server.mjs %PORT%
if errorlevel 1 (
  echo.
  echo [提示] 服务器已退出（如端口 %PORT% 被占用，可改用：set PORT=5000 ^&^& node server.mjs）。
  pause
)
