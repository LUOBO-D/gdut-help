# YouHelp 云端部署指南

本文讲**第一次**把 YouHelp 部署到一台 Linux 服务器：PostgreSQL 16 + 前后端一体的单个应用容器，再加上每日加密备份。

> **小内存服务器（2 GB 以下）不要在服务器上 `--build`。** 构建镜像时会同时跑多次 `pnpm install`，很容易把内存用光，整台机器卡死。
> 线上服务器（约 1.6 GB 内存）的日常更新用「本地构建 + 分层补丁」和 App 热更新双通道，步骤见 [HANDOFF.md](HANDOFF.md) 第 4、5 节。

---

## 1. 准备服务器

需要安装 Docker 和 Docker Compose v2（`docker compose version`）。

对外访问二选一：

- **公网域名**：用反向代理（Nginx / Caddy，或 Cloudflare）把 HTTPS 转到本机 `127.0.0.1:3000`。线上的 [youhelp.top](https://youhelp.top) 就是这种方式。只有防火墙把 443 端口限制为只放行 Cloudflare 的 IP 段时，才在 `.env.prod` 里开 `TRUST_CF_HEADERS`。
- **只给自己用**：[Tailscale](https://tailscale.com) Serve，不开公网端口，不用域名和备案，见第 4 节。

拉取代码：

```bash
git clone https://github.com/LUOBO-D/gdut-help.git /srv/gdut_help
cd /srv/gdut_help
```

---

## 2. 填写生产配置

```bash
cp docker/.env.prod.example docker/.env.prod
chmod 600 docker/.env.prod
```

生成强随机密钥并填入 `docker/.env.prod`：

```bash
openssl rand -base64 36   # POSTGRES_PASSWORD
openssl rand -base64 48   # JWT_SECRET
openssl rand -base64 48   # AUTH_CODE_SECRET
```

必须填写的字段：

- `POSTGRES_PASSWORD`、`JWT_SECRET`、`AUTH_CODE_SECRET`
- `ADMIN_EMAILS`（管理员邮箱，首次登录自动成为管理员；管理员账号能先收到灰度版热更新）
- `MAIL_DRIVER=smtp` 与 `SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM`（QQ 邮箱可在设置 → POP3/SMTP 开启后获取授权码）
- `APP_URL`（对外访问的地址，如 `https://youhelp.top`；用 Tailscale 时填 `https://<机器名>.<tailnet>.ts.net`）

其余字段（和风天气、浏览器推送、大模型推荐理由、安全告警、异地备份）都可以先留空，说明见 `docker/.env.prod.example`。

---

## 3. 构建并启动

**内存 4 GB 以上**的机器可以直接在服务器上构建：

```bash
docker compose --env-file docker/.env.prod -f docker/docker-compose.prod.yml up -d --build
```

编排会按顺序执行：

1. 启动 `postgres` 并等待健康检查通过；
2. 启动一次性的 `migrator` 容器，执行 `prisma migrate deploy`；
3. 启动以非 `root` 用户运行的 `app` 容器（监听 `127.0.0.1:3000`，同时提供 `/api/v1` 和网页版静态文件）。

**小内存服务器**：在别的机器上构建好镜像再传上去，或者按 [HANDOFF.md](HANDOFF.md) 第 4 节只替换有变化的编译产物。

验证服务健康：

```bash
curl -s http://127.0.0.1:3000/api/v1/health
```

预期返回 `{"code":0,"message":"ok","data":{"status":"ok","db":"ok",...}}`。

---

## 4. 只自用时：接入 Tailscale HTTPS

```bash
sudo tailscale serve --bg http://127.0.0.1:3000
tailscale serve status
```

打开输出的 `https://<机器名>.<tailnet>.ts.net`，就能访问网页版并安装为 PWA，也可以把它作为安卓 App 的 API 地址。

---

## 5. 每日加密备份（保留 14 天）

先生成备份口令，只做一次。**口令要另外存一份，丢了就解不开备份**：

```bash
openssl rand -base64 48 > /srv/gdut_help/docker/.backup-passphrase
chmod 600 /srv/gdut_help/docker/.backup-passphrase
```

手动试跑一次：

```bash
chmod +x docker/backup.sh
./docker/backup.sh
```

写入定时任务（`crontab -e`），每天凌晨 03:30 备份：

```cron
30 3 * * * cd /srv/gdut_help && ./docker/backup.sh >> /var/log/gduthelp-backup.log 2>&1
```

- 备份文件在 `docker/backups/gduthelp-YYYYMMDD-HHMMSS.sql.gz.enc`（AES-256 加密，旁边有 `.sha256` 校验文件）。没有口令文件时不加密，文件名是 `.sql.gz`。
- 在 `.env.prod` 里设 `BACKUP_RCLONE_REMOTE`（如 `r2:gduthelp-backups`），备份会同步到异地。
- 检查一份备份能不能解开（不碰生产数据库）：

  ```bash
  ./docker/restore-verify.sh docker/backups/gduthelp-YYYYMMDD-HHMMSS.sql.gz.enc
  ```

---

## 6. 更新、回滚与恢复

### 日常更新

- **只改了前端**：App 走热更新（`pnpm ota:canary` 先发管理员，验收后 `pnpm ota:promote` 发给所有人）；网页版按 HANDOFF.md 第 4 节替换容器里的 `/app/public`。
- **改了后端或数据库**：本地构建，先备份，再用分层补丁替换 `apps/server/dist`；有新迁移时先跑迁移。见 HANDOFF.md 第 4 节。
- 打补丁之前，先给当前镜像打一个回滚标签：`docker tag docker-app:latest docker-app:prev`。

### 回滚应用

```bash
docker tag docker-app:prev docker-app:latest
cd /srv/gdut_help/docker
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-build --no-deps --force-recreate app
```

### 从备份恢复数据库

```bash
cd /srv/gdut_help
set -a; source docker/.env.prod; set +a
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in docker/backups/gduthelp-YYYYMMDD-HHMMSS.sql.gz.enc -pass file:docker/.backup-passphrase | \
  gunzip -c | \
  docker compose --env-file docker/.env.prod -f docker/docker-compose.prod.yml exec -T postgres \
  psql -U "${POSTGRES_USER:-gduthelp}" -d "${POSTGRES_DB:-gduthelp}"
```

没加密的 `.sql.gz` 备份去掉 `openssl` 那一步，直接 `gunzip -c <文件> |` 接后面的命令。

### 常用运维命令

```bash
# 查看应用实时日志
docker compose --env-file docker/.env.prod -f docker/docker-compose.prod.yml logs -f app

# 查看容器健康状态
docker compose --env-file docker/.env.prod -f docker/docker-compose.prod.yml ps
```
