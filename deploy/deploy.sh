#!/bin/sh
# 首次部署和以后更新都用这一条：构建，换上新版本（启动时自动迁移），检查能不能打开
set -eu
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  umask 077
  echo "DB_PASSWORD=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')" > .env
  echo "已生成 deploy/.env，请妥善保管"
fi
docker compose build
docker compose up -d
port=$(sed -n 's/^PORT=//p' .env)
port=${port:-3000}
i=0
until curl -fsS -o /dev/null "http://127.0.0.1:$port/login" 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -ge 60 ]; then
    echo "服务没有起来，看日志：docker compose -f deploy/docker-compose.yml logs web" >&2
    exit 1
  fi
  sleep 1
done
echo "已启动：http://127.0.0.1:$port"
