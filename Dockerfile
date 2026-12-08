FROM node:20-slim

# 安装 pnpm（版本与 package.json 的 packageManager 字段保持一致）
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate

WORKDIR /app

# 复制 package 文件和 npm 配置
# .npmrc 里有 registry / peer-deps 等设置，必须在 install 之前就位，
# 否则镜像内的依赖解析会和本地不一致
COPY package.json pnpm-lock.yaml .npmrc ./

# 安装依赖
RUN pnpm install --frozen-lockfile

# 复制源代码
COPY . .

# 构建项目
RUN pnpm build

# 暴露端口 - 使用 PORT 环境变量或默认 5000
EXPOSE 5000

# 设置环境变量
ENV NODE_ENV=production

# 启动服务 - 确保 PORT 是有效数字
CMD ["sh", "-c", "PORT=$(echo ${PORT:-5000} | grep -E '^[0-9]+$' || echo 5000) node dist/server.js"]
