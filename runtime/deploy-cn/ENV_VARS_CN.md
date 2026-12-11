# 国内站部署环境变量清单（只列名字，不含任何值）

值放在服务器 `/etc/fenfaxia/cn.env`（权限 600，不进 Git）。「必填」= compose 里写了 `:?`，缺了起不来。

| 变量 | 必填 | 说明（谁提供） |
|---|---|---|
| `ALIPAY_APP_ID` | 否 | 待主人定 / 运维生成 |
| `ALIPAY_GATEWAY_URL` | 否 | 待主人定 / 运维生成 |
| `ALIPAY_NOTIFY_URL` | 否 | 待主人定 / 运维生成 |
| `ALIPAY_PRIVATE_KEY` | 否 | 待主人定 / 运维生成 |
| `ALIPAY_PUBLIC_KEY` | 否 | 待主人定 / 运维生成 |
| `ALIPAY_RETURN_URL` | 否 | 待主人定 / 运维生成 |
| `ALIPAY_SELLER_ID` | 否 | 待主人定 / 运维生成 |
| `BANK_TRANSFER_ACCOUNT_NAME` | 否 | 待主人定 / 运维生成 |
| `BANK_TRANSFER_ACCOUNT_NO` | 否 | 待主人定 / 运维生成 |
| `CN_AIGC_PROVIDER_CODE` | 否 | 待主人定 / 运维生成 |
| `CN_ALIYUN_SMS_ACCESS_KEY_ID` | 否 | 待主人定 / 运维生成 |
| `CN_ALIYUN_SMS_ACCESS_KEY_SECRET` | 否 | 待主人定 / 运维生成 |
| `CN_ALIYUN_SMS_SIGN_NAME` | 否 | 待主人定 / 运维生成 |
| `CN_ALIYUN_SMS_TEMPLATE_CODE` | 否 | 待主人定 / 运维生成 |
| `CN_CORS_ORIGIN` | 是 | 待主人定 / 运维生成 |
| `CN_DOMAIN` | 是 | 待主人定 / 运维生成 |
| `CN_FENFAXIA_FUNNEL_READONLY_TOKEN` | 否 | 待主人定 / 运维生成 |
| `CN_HOT_PROVIDER_KEY` | 否 | 待主人定 / 运维生成 |
| `CN_HOT_PROVIDER_NAME` | 否 | 待主人定 / 运维生成 |
| `CN_HOT_PROVIDER_URL` | 否 | 待主人定 / 运维生成 |
| `CN_JWT_REFRESH_SECRET` | 是 | 待主人定 / 运维生成 |
| `CN_JWT_SECRET` | 是 | 待主人定 / 运维生成 |
| `CN_PAYMENT_CALLBACK_SECRET` | 是 | 待主人定 / 运维生成 |
| `CN_POSTGRES_PASSWORD` | 是 | 待主人定 / 运维生成 |
| `CN_PUBLISH_DISPATCH_WEBHOOK_SECRET` | 是 | 待主人定 / 运维生成 |
| `CN_PUBLISH_DISPATCH_WEBHOOK_URL` | 是 | 待主人定 / 运维生成 |
| `CN_RAG_MAX_AGE_DAYS` | 否 | 待主人定 / 运维生成 |
| `CN_REAL_NAME_REQUIRED_FOR_PUBLISH` | 否 | 待主人定 / 运维生成 |
| `CN_REDIS_PASSWORD` | 是 | 待主人定 / 运维生成 |
| `CN_SIGNUP_SOURCE_ENABLED` | 否 | 待主人定 / 运维生成 |
| `CN_SMS_CODE_HMAC_SECRET` | 否 | 待主人定 / 运维生成 |
| `CN_SMS_PROVIDER` | 否 | 待主人定 / 运维生成 |
| `CN_WEBHOOK_ENCRYPTION_KEY` | 否 | 待主人定 / 运维生成 |
| `DEEPSEEK_API_KEY` | 否 | 待主人定 / 运维生成 |
| `IMAGE_TAG` | 是 | 待主人定 / 运维生成 |
| `QWEN_API_KEY` | 否 | 待主人定 / 运维生成 |
| `REDIS_PASSWORD` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_API_V3_KEY` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_APP_ID` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_MCH_ID` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_NOTIFY_URL` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_PLATFORM_PUBLIC_KEY` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_PLATFORM_SERIAL_NO` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_PRIVATE_KEY` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_SERIAL_NO` | 否 | 待主人定 / 运维生成 |
| `CN_ICP_FILING` | 否 | ICP 备案号，构建时写进页脚；主人提供 |
