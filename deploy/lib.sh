# 部署、升级、恢复脚本共用的函数。当前目录必须是 deploy/
say() { printf '\n\033[1;32m>> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*" >&2; }
die() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }
dc() { docker compose "$@"; }
psql_() { dc exec -T db psql -X -q -v ON_ERROR_STOP=1 -U linyan "$@"; }

IMAGE=linyan-web

need_docker() {
  command -v docker >/dev/null 2>&1 || die "没有安装 Docker，请先运行 ./deploy/deploy.sh"
  docker compose version >/dev/null 2>&1 || die "缺少 docker compose 插件，请先安装"
  docker info >/dev/null 2>&1 || die "连不上 Docker：没有启动，或者当前用户没有权限（试试 sudo）"
}

# 部署、升级、恢复不能同时跑
lock() {
  if command -v flock >/dev/null 2>&1; then
    exec 9>.lock
    flock -n 9 || die "另一个部署、升级或恢复正在进行，请等它结束"
  fi
}

get_env() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1; }
set_env() (
  umask 077
  { grep -v "^$1=" .env 2>/dev/null || true; printf '%s=%s\n' "$1" "$2"; } > .env.new
  mv .env.new .env
)

wait_db() {
  dc up -d db
  i=0
  until dc exec -T db pg_isready -q -h 127.0.0.1 -U linyan >/dev/null 2>&1; do
    i=$((i + 1)); [ "$i" -lt 60 ] || { warn "数据库没有起来"; return 1; }
    sleep 1
  done
}

# 等网站通过健康检查。最多 3 分钟；反复重启说明起不来，提前判失败
wait_web() {
  i=0
  while [ "$i" -lt 90 ]; do
    id=$(dc ps -aq web)
    if [ -n "$id" ]; then
      state=$(docker inspect -f '{{.State.Health.Status}} {{.RestartCount}}' "$id")
      case "$state" in healthy*) return 0 ;; unhealthy*) return 1 ;; esac
      [ "${state##* }" -lt 3 ] || return 1
    fi
    i=$((i + 1)); sleep 2
  done
  return 1
}

# backup <文件>：先写临时文件，确认能读出目录后才改成正式名字
backup() (
  umask 077
  dc exec -T db pg_dump -U linyan -Fc linyan > "$1.tmp" || exit 1
  dc exec -T db pg_restore --list < "$1.tmp" > /dev/null || exit 1
  mv "$1.tmp" "$1"
)

# load_backup <文件>：先完整恢复到一个新库，成功了才换上去。原来的库改名保留，不删除
load_backup() {
  old=linyan_old_$(date +%Y%m%d_%H%M%S)
  psql_ -d postgres -c 'drop database if exists linyan_restoring' -c 'create database linyan_restoring' || return 1
  dc exec -T db pg_restore -U linyan --no-owner --exit-on-error -d linyan_restoring < "$1" || return 1
  psql_ -d postgres -1 -c "alter database linyan rename to $old" -c 'alter database linyan_restoring rename to linyan' || return 1
  echo "恢复前的数据保留在数据库 $old 里"
}

migrations() { psql_ -d linyan -At -c 'select count(*) from schema_migration'; }

url() { d=$(get_env DOMAIN); if [ -n "$d" ]; then echo "https://$d"; else p=$(get_env PORT); echo "http://127.0.0.1:${p:-3000}"; fi; }
