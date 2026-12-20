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
10. 页脚六个备案位和三个客服渠道在 cn.env 填写后，要重新构建 web-cn 才会进页面。ICP 用 `CN_ICP_FILING`，其余五个备案位和客服邮箱、企业微信、热线用同名的 `NEXT_PUBLIC_*`。留空则页面显示「待填入」，不要在仓库里写备案号或客服信息。数据库默认连容器内 `postgres-cn`；改用阿里云 RDS 时在 cn.env 设置 `DATABASE_URL`。
11. MiniMax 短视频生成完成后，api-cn 会拉取文件并持久化，不再把带 `auth_key` 的临时 CDN 地址写入素材库。未配置 `ALIYUN_OSS_*` 时写入 `video_cn_data` 卷，经 `/api/v1/video/media/` 提供，并支持 HTTP Range。配齐 OSS 密钥、Bucket 与 Endpoint/Region 后改传到阿里云 OSS。`MEDIA_PUBLIC_BASE_URL` 默认 `https://$CN_DOMAIN`。
