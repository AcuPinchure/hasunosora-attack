#!/bin/bash
# 打包並部署到 Cloudflare Workers。第一次要先 npx wrangler login。
# 用法：deploy/cloudflare.sh [dev]，加 dev 只在本機模擬，不上傳
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
deploy/pack.sh "$work/site"
cp deploy/_headers "$work/site/"
export WRANGLER_SEND_METRICS=false
if [ "${1:-}" = dev ]; then npx wrangler dev --config deploy/wrangler.jsonc --assets "$work/site" --port "${PORT:-8788}"
else npx wrangler deploy --config deploy/wrangler.jsonc --assets "$work/site"; fi
