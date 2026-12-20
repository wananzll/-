#!/bin/bash
# 在本文件夹里运行：bash 安装.sh
set -e
cd "$(dirname "$0")"
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
npx --yes --registry=https://registry.npmmirror.com @electron/packager . "了了的狗狗" --platform=darwin --arch=arm64 --out=dist --overwrite --app-bundle-id=com.liaoliao.dog
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/了了的狗狗.app.old"
[ -d "$HOME/Applications/了了的狗狗.app" ] && mv "$HOME/Applications/了了的狗狗.app" "$HOME/Applications/了了的狗狗.app.old"
cp -R "dist/了了的狗狗-darwin-arm64/了了的狗狗.app" "$HOME/Applications/"
open "$HOME/Applications/了了的狗狗.app"
echo "装好了"
