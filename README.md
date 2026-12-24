# 临研项目管理

SMO / CRO 内部用的项目管理系统：谁在管哪个项目、受试者访视有没有超窗、做完的工作收没收到钱。
给 10 人左右、二三十个项目的团队设计，组长层级可选。

不做 EDC、eTMF、药物警戒和随机化。监查报告只用于内部管理，不作为正式 GCP 记录。
**不要录入受试者姓名、身份证号或病历照片**，系统只存编号。

## 部署

需要一台 Linux 服务器（2 核 4G 够用）。把代码放上去，进入项目目录运行：

```bash
sudo ./deploy/deploy.sh
```

它会按提示问域名和老板账号，装好 Docker、数据库、网站、每日备份和 HTTPS 证书，最后显示老板的初始密码。

- **域名**：先解析到服务器，安全组放行 80 和 443。大陆服务器的域名要先备案。没有域名就回车跳过，之后再运行 `sudo ./deploy/deploy.sh --domain 你的域名`。
- **已有自己的反向代理**：跳过域名，把 HTTPS 转发到 `127.0.0.1:3000`，并带上 `X-Forwarded-Proto` 和原始 `Host`。端口可以在 `deploy/.env` 里用 `PORT` 改。
- **`deploy/.env`**：里面有数据库密码，不会进 git，请另外保存一份。改了它以后，再运行一次 `deploy.sh` 生效。
- **企业微信提醒**：在群里添加机器人，把地址写进 `deploy/.env` 的 `WECOM_WEBHOOK=`，再运行一次 `deploy.sh`。每天 8:30 后发一次超窗、快截止的访视和到期任务，只有项目名和受试者编号，不含金额。
- **国内拉不下镜像**：按云厂商文档给 Docker 配置镜像加速，再重新运行。

## 升级

```bash
sudo ./deploy/upgrade.sh
```

依次拉代码、构建、备份、换新版本、检查。构建期间网站照常使用，切换时停一小会儿。新版本起不来会自动退回原来的版本和数据。不能从 GitHub 拉代码的服务器，手动更新代码后加 `--no-pull`。

## 备份与恢复

`backups/` 每 24 小时备份一次，每次升级前也备份一次。旧备份不会自动清理，请定期查看磁盘空间。备份和数据库在同一台机器上，**请另外同步一份到别处**。

```bash
sudo ./deploy/restore.sh backups/文件名.dump
```

恢复前的数据不会删除，会改名留在数据库里。

忘记老板密码时重置：

```bash
sudo docker compose -f deploy/docker-compose.yml exec web npm run -s admin -- 登录名 姓名
```

## 第一次录入数据

1. 老板在“账号管理”里添加账号，把初始密码交给本人，首次登录会要求修改。
2. 在“项目”页点“从 Excel 导入”，依次导入项目、收款、受试者。每一步先检查再导入，有一行不对就整批不导。
3. 访视模板和方案对不上的项目，导入受试者之前先在项目里修订访视计划。

## 本地开发

需要 Node 22.18 以上和 PostgreSQL 16。

```bash
npm ci
```

```bash
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/linyan
```

```bash
npm run migrate && npm run demo && npm run dev
```

`npm run demo` 只能灌进空库，账号有 boss、finance、linxiao（CRC）、xiaofang（实习生）、jiayaoye（申办方），密码都是 `demo-123456`，不要用在正式环境。

测试需要一个可以建库的连接，会自建临时库，用完删除：

```bash
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm test
```

## 代码结构

| 位置 | 内容 |
|---|---|
| `lib/rules.ts` | 业务规则：收款节点、逾期、进度、访视窗口、负荷、人力成本。纯函数 |
| `lib/state.ts` | 读数据。**权限只在这里判一次**，页面拿到的已经是裁剪过的数据 |
| `lib/ops.ts` | 全部写操作。一个事务内完成权限校验、修改和操作记录 |
| `app/(main)/` | 各个页面 |
| `migrations/` | 数据库迁移。已经上线的文件不要改，新增一个 |

几条约定：

- “今天”一律用 `rules.ts` 的 `today()`，按北京时间算，SQL 里不用 `current_date`。
- 金额单位是元，界面上显示为万元。
- 派工、收款和受试者记录不物理删除，只结束或作废。
- 合同变更只新增或修改没开票的收款节点，必须填原因。

`docs/旧系统/` 是上一版系统的分析文档，只作参考。旧代码在 git 历史里。
