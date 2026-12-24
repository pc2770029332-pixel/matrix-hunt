#!/bin/bash
# 矩阵追猎：零号协议 —— macOS 启动脚本
# 双击本文件会在项目目录启动本地静态服务器，并打开浏览器。
# 停止服务器：在终端窗口按 Control+C。

set -u

cd "$(dirname "$0")" || {
  echo "无法进入脚本所在目录。"
  read -r -p "按回车键关闭..."
  exit 1
}

if ! command -v node >/dev/null 2>&1; then
  echo "未找到 Node.js。"
  echo "请先安装 Node.js 18 或更高版本（推荐 22 LTS 或更新版本）：https://nodejs.org/"
  read -r -p "按回车键关闭..."
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if [ "${NODE_MAJOR:-0}" -lt 18 ] 2>/dev/null; then
  echo "当前 Node.js 版本过低：$(node -v 2>/dev/null || echo unknown)"
  echo "请安装 Node.js 18 或更高版本（推荐 22 LTS 或更新版本）：https://nodejs.org/"
  read -r -p "按回车键关闭..."
  exit 1
fi

PORT="${PORT:-4173}"
echo "正在启动矩阵追猎：http://127.0.0.1:${PORT}/"
echo "停止服务：在终端按 Control+C"
echo

# 服务启动后自动打开浏览器（1 秒延迟）
(sleep 1; open "http://127.0.0.1:${PORT}/") &

exec node server.mjs "${PORT}"
