#!/bin/bash
# 打包並部署到 Cloudflare Workers。第一次要先 npx wrangler login。
#   deploy/cloudflare.sh                正式版，玩家看到的
#   deploy/cloudflare.sh preview [名稱]  預覽版，不影響正式版；名稱預設為 dev，會成為網址的開頭
#   deploy/cloudflare.sh local          只在本機模擬，不上傳
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
deploy/pack.sh "$work/site"
cp deploy/_headers "$work/site/"
cp deploy/wrangler.jsonc "$work/"
export WRANGLER_SEND_METRICS=false
config=(--config "$work/wrangler.jsonc")
case "${1:-}" in
  '') npx wrangler deploy "${config[@]}" ;;
  preview) npx wrangler preview "${config[@]}" --name "${2:-dev}" ;;
  local) npx wrangler dev "${config[@]}" --port "${PORT:-8788}" ;;
  *) echo "不認得的用法：$1" >&2; exit 1 ;;
esac
