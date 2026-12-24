#!/bin/sh
# 用备份恢复数据：./deploy/restore.sh backups/文件名.dump
# 现在的数据不会删除，改名保留在数据库里。
set -eu
[ $# = 1 ] && [ -f "$1" ] || { echo "用法：./deploy/restore.sh backups/文件名.dump" >&2; exit 2; }
file=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")"
. ./lib.sh
need_docker
lock
if [ -t 0 ]; then
  printf '系统里的数据会换成 %s 里的内容，之后录入的都看不到。输入 yes 继续：' "$(basename "$file")"
  read -r REPLY; [ "$REPLY" = yes ] || die "已取消"
fi
wait_db
say "停止网站并恢复"
dc stop web remind backup
ok=1; load_backup "$file" || ok=''
dc up -d --no-build web
wait_web || die "网站没有起来，请看日志：docker compose -f deploy/docker-compose.yml logs web"
dc up -d --no-build
[ -n "$ok" ] || die "恢复失败，数据没有变，网站已经重新打开"
say "恢复完成：$(url)"
