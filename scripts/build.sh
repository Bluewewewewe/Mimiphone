#!/bin/bash
set -Eeuo pipefail

COZE_WORKSPACE_PATH="${COZE_WORKSPACE_PATH:-$(pwd)}"
cd "${COZE_WORKSPACE_PATH}"

echo "Installing dependencies..."
pnpm install --prefer-frozen-lockfile --prefer-offline --loglevel debug --reporter=append-only

# 生成构建版本号（时间戳）
echo "export const BUILD_VERSION = \"$(date +%Y%m%d%H%M%S)\";" > src/build-version.ts
echo "Build version set"

# 自动给小作坊静态资源打版本号
# 以前是手动改 index.html 里的 ?v=14、?v=15，改一次忘一次，
# 结果文件更新了但浏览器还拿着老缓存跑。现在按文件内容算 hash，
# 内容一变版本号就自动变，不用再手改。
MIMI_DIR="public/mimi/mimi_university_new1"
if [ -f "$MIMI_DIR/index.html" ]; then
  echo "Stamping static asset versions..."
  for target in "$MIMI_DIR"/js/*.js "$MIMI_DIR"/css/*.css; do
    [ -f "$target" ] || continue
    base=$(basename "$target")
    hash=$(md5sum "$target" | cut -c1-8)
    # 只替换 index.html 里带 ?v= 的那几处，没带的不管
    sed -i "s|\($base\)?v=[0-9a-zA-Z]*|\1?v=$hash|g" "$MIMI_DIR/index.html"
    echo "  $base -> $hash"
  done
  grep -o '[a-z]*\.\(js\|css\)?v=[0-9a-zA-Z]*' "$MIMI_DIR/index.html" || true
fi

echo "Building the Next.js project..."
pnpm next build

echo "Bundling server with tsup..."
pnpm tsup src/server.ts --format cjs --platform node --target node20 --outDir dist --no-splitting --no-minify

echo "Build completed successfully!"
