#!/bin/bash
# 打包並部署到有 Docker 的伺服器。用法：deploy/deploy.sh 使用者@主機 遠端資料夾
set -euo pipefail
cd "$(dirname "$0")/.."
host=$1 dir=$2
npm run build >/dev/null
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/site/assets"
cp -R dist/debug "$work/site/"
cp dist/index.html dist/main.js dist/style.css "$work/site/"
# dist 會留著舊版的檔案，只帶這一版用到的
for file in dist/assets/*; do
  name=$(basename "$file")
  if [ "$name" = OFL.txt ] || grep -qF "$name" dist/main.js dist/style.css dist/index.html; then cp "$file" "$work/site/assets/"; fi
done
find "$work/site" -type f ! -name '*.woff2' -exec gzip -9 -k -n {} +
cp deploy/compose.yaml deploy/nginx.conf "$work/"
chmod -R a+rX "$work"
ssh "$host" "mkdir -p '$dir/site'"
# 首頁最後才換；舊檔等新檔都到了才刪
rsync -rlpt --delete-after "$work/site/" "$host:$dir/site/"
rsync -lpt "$work/compose.yaml" "$work/nginx.conf" "$host:$dir/"
ssh "$host" "cd '$dir' && docker compose up -d --force-recreate && docker compose ps"
