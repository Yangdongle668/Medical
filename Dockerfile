FROM node:22-alpine AS build
ARG NPM_REGISTRY=https://registry.npmjs.org
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --registry="$NPM_REGISTRY"
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
RUN mkdir -p .next/cache && chown -R node .next
USER node
EXPOSE 3000
# 迁移带锁，每个文件只执行一次；失败就不启动，不会让新代码跑在旧库上
CMD ["sh", "-c", "npm run -s migrate && exec npm start"]
