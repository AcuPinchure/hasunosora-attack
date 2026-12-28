#!/bin/bash
# 打包，並把這一版用到的檔案放進指定的資料夾。用法：deploy/pack.sh 資料夾
set -euo pipefail
cd "$(dirname "$0")/.."
site=$1
npm run build >/dev/null
mkdir -p "$site/assets"
cp -R dist/debug "$site/"
cp dist/index.html dist/main.js dist/style.css "$site/"
# dist 會留著舊版的檔案，只帶這一版用到的
for file in dist/assets/*; do
  name=$(basename "$file")
  if [ "$name" = OFL.txt ] || grep -qF "$name" dist/main.js dist/style.css dist/index.html; then cp "$file" "$site/assets/"; fi
done
