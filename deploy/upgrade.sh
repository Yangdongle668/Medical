#!/bin/sh
# 一键升级：拉代码 → 构建 → 停机备份 → 换新版本 → 检查。任何一步失败都自动退回原来的版本和数据。
#   ./deploy/upgrade.sh             升级到最新版
#   ./deploy/upgrade.sh --no-pull   不拉代码，用当前目录里的代码（手动上传代码时用）
#   ./deploy/upgrade.sh --force     已经是最新版也重新构建一次
set -eu

phase=start

on_exit() {
  code=$?
  trap - EXIT
  trap '' INT TERM HUP # 退回过程中不允许再被打断
  set +e
  case "$phase" in
    build)
      warn "升级没有完成，正在运行的版本没有受影响。"
      back_code ;;
    switch) rollback ;;
  esac
  [ "$code" != 0 ] || [ "$phase" = done ] || code=1
  exit "$code"
}

back_code() {
  if [ "$pull" = 1 ] && [ "$(git rev-parse HEAD)" != "$from" ]; then git reset -q --keep "$from"; fi
}

rollback() {
  warn "新版本没有起来，正在退回……"
  dc logs --tail 40 web >&2
  dc stop web remind backup
  docker tag "$IMAGE:previous" "$IMAGE:latest"
  back_code
  # 只有新版本动过数据库结构才需要恢复；网站已经停了，备份之后没有人写过数据
  if [ -f "$dump" ]; then
    wait_db
    if [ "$(migrations)" != "$before" ]; then
      load_backup "$dump" || { warn "数据恢复失败，网站保持停止。备份在 backups/$(basename "$dump")，请联系技术人员"; return; }
    fi
  fi
  dc up -d --no-build web
  if wait_web && dc up -d --no-build; then
    warn "已退回原来的版本，数据没有丢。上面的日志是新版本失败的原因。"
  else
    warn "原来的版本也没有起来，请看日志：docker compose -f deploy/docker-compose.yml logs web"
  fi
}

main() {
  cd "$(dirname "$0")"
  . ./lib.sh
  pull=1 force=''
  for a in "$@"; do
    case "$a" in --no-pull) pull=0 ;; --force) force=1 ;; *) die "不认识的参数：$a" ;; esac
  done
  need_docker
  [ -f .deployed ] && [ -f .env ] || die "这里还没有部署过，请先运行 ./deploy/deploy.sh"
  lock
  docker image inspect "$IMAGE:latest" >/dev/null 2>&1 || die "找不到正在使用的镜像 $IMAGE:latest，请先运行 ./deploy/deploy.sh"
  dump=''

  if [ "$pull" = 1 ]; then
    [ -z "$(git status --porcelain --untracked-files=no)" ] || die "这台服务器上的代码被改过，为了不覆盖已停止。运行 git status 查看"
    from=$(git rev-parse HEAD)
    say "拉取新代码"
    git fetch || die "拉取失败，请检查网络和 GitHub 权限。什么都没有改动"
    git rev-parse -q --verify '@{u}' >/dev/null || die "当前分支没有对应的远程分支，请先 git checkout main"
    if [ "$(cat .deployed)" = "$(git rev-parse '@{u}')" ] && [ -z "$force" ]; then echo "已经是最新版"; phase=done; return; fi
    git --no-pager log --oneline "$from..@{u}"
    phase=build
    git merge -q --ff-only '@{u}'
  fi

  phase=build
  say "构建新版本，期间网站照常使用"
  # 记住正在用的镜像，失败时退回
  stale=$(docker image inspect -f '{{.Id}}' "$IMAGE:previous" 2>/dev/null || true)
  docker tag "$IMAGE:latest" "$IMAGE:previous"
  dc build web

  say "备份并切换，网站会停一小会儿"
  wait_db
  before=$(migrations)
  dump=../backups/before-upgrade-$(date +%Y%m%d-%H%M%S).dump
  phase=switch
  dc stop web remind backup
  backup "$dump"
  echo "备份：backups/$(basename "$dump")"
  dc up -d --no-build web
  wait_web
  phase=done
  dc up -d --no-build || warn "网站已升级，但提醒、备份或 HTTPS 服务没有起来，请运行 ./deploy/deploy.sh 查看原因"
  git rev-parse HEAD > .deployed 2>/dev/null || echo unknown > .deployed
  # 清掉更早的那个旧镜像；还有别处在用时 Docker 会拒绝，不影响
  if [ -n "$stale" ] && [ "$stale" != "$(docker image inspect -f '{{.Id}}' "$IMAGE:previous")" ] && [ "$stale" != "$(docker image inspect -f '{{.Id}}' "$IMAGE:latest")" ]; then
    docker rmi "$stale" >/dev/null 2>&1 || true
  fi
  say "升级完成：$(url)"
}

trap on_exit EXIT
trap 'exit 130' INT TERM HUP
# 整个文件先读完再执行，拉代码时脚本自己被更新也不会出错
main "$@"
exit
