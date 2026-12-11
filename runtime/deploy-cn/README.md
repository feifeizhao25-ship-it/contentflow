# 分发侠国内站：单独部署步骤（草稿，待主人定）

本目录只是部署模板，**没有部署任何东西**。服务器、域名、证书、备案号和所有密钥都由主人提供。

1. 境内云主机（主人选定；软著资料写的是阿里云服务器）安装 Docker 与 Compose 插件；安全组只放行 80/443 与运维 SSH。
2. `git clone` 仓库到服务器，检出主人批准合并后的 `main` 提交；`export IMAGE_TAG=<该提交短 SHA>`。
3. 按 `ENV_VARS_CN.md` 在 `/etc/fenfaxia/cn.env` 填值（`chmod 600`）。随机密钥用 `openssl rand -hex 32` 现场生成，不要复用测试值。
4. 证书放 `/etc/fenfaxia/tls/fullchain.pem`、`privkey.pem`。
5. 先迁移数据库：`docker compose --env-file /etc/fenfaxia/cn.env -f docker-compose.cn.yml run --rm api-cn npx prisma migrate deploy --schema src/database/prisma/schema.prisma`（api 镜像入口脚本也会执行，见 `api/docker-entrypoint.sh`）。
6. `docker compose --env-file /etc/fenfaxia/cn.env -f docker-compose.cn.yml up -d --build`。
7. 验收：`curl -fsS https://$CN_DOMAIN/api/health`、`/login` 返回 200；响应头含 HSTS / nosniff / DENY；`/api/v1/auth/...` 连续请求会被限速。
8. 备份：`scripts/backup/backup.sh` 配到 cron（每天），备份文件放到境内对象存储；每月做一次恢复演练。
9. 回滚：`scripts/rollback.sh` 或把 `IMAGE_TAG` 改回上一个版本后 `up -d`。
10. 页脚备案号：构建 web-cn 时传 `NEXT_PUBLIC_ICP_FILING`（主人提供的真实备案号）；没填时页面不显示编造的号码。
