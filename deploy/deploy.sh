#!/bin/sh
# 一键部署。第一次运行会安装好全部东西；以后改了 deploy/.env，再运行一次让它生效。
# 更新版本请用 upgrade.sh。
#   ./deploy/deploy.sh                          按提示回答
#   ./deploy/deploy.sh --domain a.example.com   指定域名，自动申请 HTTPS 证书
#   ./deploy/deploy.sh --cn                     服务器在国内，npm 走国内镜像
set -eu
cd "$(dirname "$0")"
. ./lib.sh

domain='' cn=''
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) domain=${2:-}; [ -n "$domain" ] || die "--domain 后面要写域名"; shift 2 ;;
    --cn) cn=1; shift ;;
    *) die "不认识的参数：$1" ;;
  esac
done
tty=''; if [ -t 0 ]; then tty=1; fi
ask() { printf '%s' "$1" >&2; read -r REPLY || die "已取消"; }

first=''; [ -f .deployed ] || first=1

if [ -n "$first" ] && [ -n "$tty" ] && [ -z "$cn" ] && [ ! -f .env ]; then
  ask "服务器在中国大陆吗？(y/N) "; case "$REPLY" in y|Y) cn=1 ;; esac
fi

if ! command -v docker >/dev/null 2>&1; then
  [ "$(id -u)" = 0 ] || die "没有安装 Docker。请用 sudo 运行本脚本，或自己装好 Docker 再来"
  [ -n "$tty" ] || die "没有安装 Docker，请先安装"
  ask "没有安装 Docker。现在用 Docker 官方脚本安装吗？(y/N) "
  case "$REPLY" in y|Y) ;; *) die "已取消" ;; esac
  f=$(mktemp)
  curl -fsSL https://get.docker.com -o "$f" || die "下载 Docker 安装脚本失败。可以按服务器厂商的文档安装 Docker，再运行本脚本"
  if [ -n "$cn" ]; then sh "$f" --mirror Aliyun; else sh "$f"; fi
  systemctl enable --now docker 2>/dev/null || true
fi
need_docker
lock

if [ -z "$(get_env DB_PASSWORD)" ]; then
  [ -z "$(docker volume ls -q -f name='^linyan_db$')" ] || die "数据库已经存在，但 deploy/.env 里没有密码。请把原来的 deploy/.env 放回来"
  set_env DB_PASSWORD "$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
  echo "已生成 deploy/.env，里面有数据库密码，请另外保存一份"
fi
if [ -n "$cn" ]; then set_env NPM_REGISTRY https://registry.npmmirror.com; fi
if [ -n "$first" ] && [ -n "$tty" ] && [ -z "$domain" ] && [ -z "$(get_env DOMAIN)" ]; then
  ask "域名（要先解析到这台服务器；没有就直接回车）："; domain=$REPLY
fi
if [ -n "$domain" ]; then
  printf '%s' "$domain" | grep -Eq '^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$' || die "域名不对：$domain（不要带 https:// 和斜杠）"
  set_env DOMAIN "$domain"
  set_env COMPOSE_PROFILES https
fi
mkdir -p ../backups
chmod 700 ../backups 2>/dev/null || true

if [ -n "$first" ]; then
  say "构建镜像，第一次要几分钟"
  dc build web || die "构建失败。如果是拉不下 node、postgres 镜像，请按云厂商文档给 Docker 配置镜像加速，再运行一次"
fi

say "启动"
wait_db || die "请看日志：docker compose -f deploy/docker-compose.yml logs db"
dc up -d --no-build web
wait_web || { dc logs --tail 40 web >&2; die "网站没有起来，原因见上面的日志"; }
dc up -d --no-build
if [ -n "$first" ]; then git rev-parse HEAD > .deployed 2>/dev/null || echo unknown > .deployed; fi

if [ "$(psql_ -d linyan -At -c "select count(*) from person where role='boss' and active" < /dev/null)" = 0 ]; then
  if [ -n "$tty" ]; then
    say "创建老板账号"
    login=''
    until printf '%s' "$login" | grep -Eq '^[a-z0-9_.-]{2,30}$'; do ask "登录名（2 到 30 位小写字母、数字）："; login=$REPLY; done
    name=''
    until [ -n "$name" ]; do ask "姓名："; name=$REPLY; done
    dc exec -T web npm run -s admin -- "$login" "$name" < /dev/null
  else
    warn "还没有老板账号，请运行：docker compose -f deploy/docker-compose.yml exec web npm run -s admin -- 登录名 姓名"
  fi
fi

say "完成：$(url)"
if [ -n "$(get_env DOMAIN)" ]; then
  echo "打不开时检查三件事：域名是否解析到这台服务器；安全组是否放行 80 和 443；大陆服务器的域名是否已备案。"
else
  echo "现在只能在这台服务器上打开。要让大家访问，准备好域名后运行：./deploy/deploy.sh --domain 你的域名"
fi
echo "以后更新版本：./deploy/upgrade.sh"
