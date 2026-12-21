#!/bin/bash
# 在本文件夹里运行：bash 安装.sh
set -e
cd "$(dirname "$0")"
# 叫声文件不在仓库里，第一次装要先生成（需要 ffmpeg 和网络）
for d in dogs/*/; do
  if [ ! -f "$d/sounds/sounds.json" ]; then
    if command -v ffmpeg >/dev/null; then bash tools/做叫声.sh "$d/sounds" || echo "⚠️ 叫声没做成，装好后狗狗不会出声"
    else echo "⚠️ 没有 ffmpeg，跳过叫声：装好后狗狗不会出声"; fi
  fi
done
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
npx --yes --registry=https://registry.npmmirror.com @electron/packager . "了了的狗狗" --platform=darwin --arch=arm64 --out=dist --overwrite --app-bundle-id=com.liaoliao.dog
mkdir -p "$HOME/Applications"
# 旧版不直接删：挪到 桌面/_待删除/日期-了了的狗狗旧版/ 等她自己清
if [ -d "$HOME/Applications/了了的狗狗.app" ]; then
  old="$HOME/Desktop/_待删除/$(date +%F)-了了的狗狗旧版"; mkdir -p "$old"
  mv "$HOME/Applications/了了的狗狗.app" "$old/了了的狗狗-$(date +%H%M%S).app"
fi
cp -R "dist/了了的狗狗-darwin-arm64/了了的狗狗.app" "$HOME/Applications/"
open "$HOME/Applications/了了的狗狗.app"
echo "装好了"
