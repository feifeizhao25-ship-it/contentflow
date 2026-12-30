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
| `CN_AIGC_PROVIDER_CODE` | 否 | 注入容器 `AIGC_PROVIDER_CODE`。AI 生成内容隐式标识的服务提供者编码：写入 `provider_code` 和 GB 45438-2025 的 `ContentProducer`。留空则为空，不编造。具体填哪种编号待确认（代码注释举例为统一社会信用代码，仓库不写死） |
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
| `DASHSCOPE_API_KEY` | 否 | 百炼（DashScope）密钥的规范名。文本、通义万相、text-embedding-v4、qwen3-rerank 都读这一把 |
| `QWEN_API_KEY` | 否 | 已废弃。只在 `DASHSCOPE_API_KEY` 与 `FENFAXIA_DASHSCOPE_API_KEY` 都为空时，当作同一把百炼密钥 |
| `REDIS_PASSWORD` | 否 | 容器内变量名，由 `CN_REDIS_PASSWORD` 注入。cn.env 里不要再写一把同值的 `REDIS_PASSWORD` |
| `WECHAT_MP_APP_ID` | 否 | 微信公众号 AppId。与 `WECHAT_MP_APP_SECRET` 同时配置才走 freepublish；缺一则不能代发 |
| `WECHAT_MP_APP_SECRET` | 否 | 微信公众号 AppSecret。只放服务器环境变量，不进仓库 |
| `WECHAT_OPEN_COMPONENT_APPID` | 否 | 微信开放平台第三方平台应用编号。五把与下面四项同时配置，才提供多公众号扫码授权。都留空则返回中文未配置说明 |
| `WECHAT_OPEN_COMPONENT_SECRET` | 否 | 第三方平台应用密钥。只放服务器环境变量，不进仓库 |
| `WECHAT_OPEN_VERIFY_TOKEN` | 否 | 授权事件接收的消息校验令牌。只放服务器环境变量 |
| `WECHAT_OPEN_ENCODING_AES_KEY` | 否 | 授权事件接收的 43 位消息加密密钥。只放服务器环境变量 |
| `WECHAT_OPEN_REDIRECT_URI` | 否 | 公众号授权完成后回到的 https 地址，一般是网页 `/accounts/wechat-callback` |
| `WECHAT_PAY_API_V3_KEY` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_APP_ID` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_MCH_ID` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_NOTIFY_URL` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_PLATFORM_PUBLIC_KEY` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_PLATFORM_SERIAL_NO` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_PRIVATE_KEY` | 否 | 待主人定 / 运维生成 |
| `WECHAT_PAY_SERIAL_NO` | 否 | 待主人定 / 运维生成 |
| `CN_ICP_FILING` | 否 | ICP 备案号，构建 web-cn 时写入页脚。`NEXT_PUBLIC_ICP_FILING` 是别名，`CN_ICP_FILING` 优先。留空显示「待填入」 |
| `DATABASE_URL` | 否 | 留空则 api-cn 连容器内 `postgres-cn`。填写后整段覆盖，例如阿里云 RDS PostgreSQL。不要把真实密码写进仓库。本地 `postgres-cn` 仍会启动，所以 `CN_POSTGRES_PASSWORD` 仍然必填 |


## 2026-12-12 新增（修复轮）

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| MINIMAX_API_KEY | 空 | 国内版 AI 封面（image-01）与朗读（speech-2.8）的共用密钥。空且未配 MINIMAX_CN_API_KEY = 未开通。只放服务器环境变量，不进仓库 |
| MINIMAX_CN_API_KEY | 空 | 国内 MiniMax 密钥，优先于 MINIMAX_API_KEY。配了它即使没有 DASHSCOPE_API_KEY，封面、朗读和拍照识别也可开通 |
| MATERIAL_STORE_DIR | /app/data/materials | 未配置阿里云 OSS 时，素材库文件落在这个目录 |
| ALIYUN_OSS_ACCESS_KEY_ID 等 | 空 | 与短视频持久化共用。配齐 OSS 后素材优先上传对象存储；未配置则走本地落盘 |
| CN_IMAGE_PROVIDER / CN_TTS_PROVIDER | minimax | 设为 off 关闭 |
| MINIMAX_TTS_VOICE | female-shaonv | 音色（草稿，待主人定） |
| CN_VIDEO_PROVIDER | 空 | 待确认。compose 会传入 api-cn，但当前运行时代码没有读取它。工作室页的「视频生成服务尚未开通」是页面里的固定句子，不看这个变量 |
| CN_PLATFORM_BINDING_ENABLED | 0 | 平台授权开通后设 1 |
| KNOWLEDGE_REFRESH_ENABLED | 0 | 知识自动更新定时任务 |
| KNOWLEDGE_REVIEWER_EMAILS | 空 | 审核台 /knowledge-review 的访问名单（草稿，待主人定） |


## 2026-12-14 变量名对齐

值仍然只放服务器 `/etc/fenfaxia/cn.env`。示例文件里这些名字都是空的，或写成 `<填写>` 的占位，没有真实密钥。

### 百炼密钥

规范名是 `DASHSCOPE_API_KEY`。代码（`bailianApiKey`）按下面顺序取第一把非空值：

1. `FENFAXIA_DASHSCOPE_API_KEY`（产品服务器单独的一把，有则优先）
2. `DASHSCOPE_API_KEY`（规范名）
3. `QWEN_API_KEY`（已废弃别名）

三把都空时，text-embedding-v4 与 qwen3-rerank 不请求百炼：向量用本地中文分词 n-gram，检索用 BM25 与向量的 RRF 融合，重排用中文词项重叠。合规资料检索里的 BM25 不读这把密钥。单测环境即使误配了密钥也不发起真实付费调用。

`CN_AIGC_PROVIDER_CODE` 的含义见上表。它不是模型密钥。具体编号待确认，不要在仓库里填统一社会信用代码或其他备案号。

### 2026-12-17 方案 A 的空配置位

这些名字留空。页面显示「待填入」，不要在仓库里填真实号码或链接。

国内 compose 已经把下面的页脚、客服变量传给 web-cn 的构建参数和运行环境，把朗读相关变量传给 api-cn。cn.env 填上真实值后，重新构建对应服务就会生效。页脚是 `NEXT_PUBLIC_`，只重启 web-cn、不重新构建，页面仍是构建时的字。留空时继续显示「待填入」。

| 变量 | 说明 |
| --- | --- |
| `NEXT_PUBLIC_PSB_FILING` | 公安联网备案号 |
| `NEXT_PUBLIC_MPS_FILING` | 公安联网备案号预留别名。留空则回退 `NEXT_PUBLIC_PSB_FILING`；都空则页脚不展示 |
| `NEXT_PUBLIC_MPS_FILING_CODE` | 公安备案查询用数字编号。留空则从备案号里取数字；没有数字则只链到 https://beian.mps.gov.cn/ |
| `NEXT_PUBLIC_ICP_LICENSE` | ICP 经营许可证号 |
| `NEXT_PUBLIC_MODEL_FILING_LIST` | 已备案大模型清单与备案号 |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | 客服邮箱 |
| `NEXT_PUBLIC_SUPPORT_WECOM_URL` | 企业微信客服链接，须为 https |
| `NEXT_PUBLIC_SUPPORT_HOTLINE` | 客服热线。400 热线待付费用户超过一万后再填 |
| `CN_TTS_PROVIDER` | 默认 `minimax`。设为 `aliyun-cosyvoice` 只表示预留阿里云 CosyVoice |
| `ALIYUN_COSYVOICE_API_KEY` | CosyVoice 密钥。留空则不调用 |
| `CN_TTS_VOICE_FEMALE` | 中性女声的 MiniMax 音色编号。留空则用 `female-shaonv` |
| `CN_TTS_VOICE_MALE` | 中性男声的 MiniMax 音色编号。留空则用预设 `male-qn-qingse` |
| `ALIYUN_BAILIAN_API_KEY` | 阿里云百炼。留空时语音输入用浏览器识别 |
| `CN_SLIDE_VIDEO` | 设为 `on` 才尝试图文配音合成，并且本机要有 FFmpeg |
| `NEXT_PUBLIC_ICP_FILING` | ICP 备案号的页面变量名。cn.env 用 `CN_ICP_FILING` 即可，这个名字是别名 |
| `NEXT_PUBLIC_ALGORITHM_FILING` | 算法备案号 |
| `NEXT_PUBLIC_GENERATIVE_AI_FILING` | 生成式人工智能备案号 |

### 本轮补进 compose 与示例的变量

「读取」是容器内变量名。cn.env 与下表「变量」列相同，除非注明了宿主名。

| 变量 | 读取位置 | compose | 说明 |
| --- | --- | --- | --- |
| `DASHSCOPE_API_KEY` | `runtime/api` `bailianApiKey`、`ai.service.ts` | api-cn | 百炼规范名 |
| `FENFAXIA_DASHSCOPE_API_KEY` | 同上，优先于规范名 | api-cn | 产品服务器别名。留空则忽略 |
| `QWEN_API_KEY` | 同上，最后才用 | api-cn | 已废弃别名 |
| `FENFAXIA_DEEPSEEK_API_KEY` | `resolveFenfaxiaKeys` | api-cn | 有值时优先于 `DEEPSEEK_API_KEY` |
| `ARK_API_KEY` / `FENFAXIA_ARK_API_KEY` | 同上 | api-cn | 方舟。`FENFAXIA_` 优先。都空则不用方舟 |
| `KLING_ACCESS_KEY` / `KLING_SECRET_KEY` | 同上 | api-cn | 可灵。对应的 `FENFAXIA_KLING_*` 优先 |
| `FENFAXIA_KLING_API_BASE` | `ai.service.ts` | api-cn | 留空则不调用可灵。只接受 https 且主机在境内后缀内 |
| `WECHAT_MP_APP_ID` / `WECHAT_MP_APP_SECRET` | `wechat-mp-freepublish.ts`、`manual-publish.ts` | api-cn | 公众号 freepublish。缺一则不能代发 |
| `WECHAT_OPEN_COMPONENT_APPID` / `WECHAT_OPEN_COMPONENT_SECRET` / `WECHAT_OPEN_VERIFY_TOKEN` / `WECHAT_OPEN_ENCODING_AES_KEY` / `WECHAT_OPEN_REDIRECT_URI` | `wechat-open.config.ts` | api-cn | 第三方平台多公众号授权。授权事件地址为 `/api/v1/wechat-open/component/event`，消息与事件接收地址为 `/api/v1/wechat-open/component/event/$APPID$`。五把都空则不能扫码绑定，不报 500 |
| `CN_ALIYUN_SMS_ENDPOINT` | 容器名 `ALIYUN_SMS_ENDPOINT` | api-cn | 留空用代码默认。非 https 或非 `*.aliyuncs.com` 视为未配置 |
| `MINIMAX_API_BASE` / `MINIMAX_IMAGE_MODEL` / `MINIMAX_TTS_MODEL` | `minimax-provider.ts` | api-cn | 留空用代码默认，不在这里写模型名 |
| `MINIMAX_VISION_API_BASE` / `MINIMAX_VISION_MODEL` | `image-recognize.ts` | api-cn | 国内拍照识别。地址留空则先用 `MINIMAX_API_BASE`，再用 `https://api.minimax.cn`。模型留空则用 `MiniMax-M3.1-Flash`。空字符串视为未设置 |
| `KNOWLEDGE_REFRESH_CRON` / `KNOWLEDGE_REFRESH_DIR` / `KNOWLEDGE_REFRESH_WATCHLIST` / `RAG_POLICY_DIR` | 知识更新 | api-cn | 留空用代码默认路径和每周一 04:00 |
| `DEVELOPER_SURFACE_ENABLED` | api 与 web-cn | api-cn、web-cn | 只有字面值 `true` 才打开开发者页 |
| `DEVELOPER_API_KEYS_ENABLED` | `api-key.service.ts` | api-cn | 只有字面值 `true` 才允许创建密钥 |
| `SENTRY_DSN` / `SENTRY_URL` | `runtime/web-cn` `instrumentation.ts`、`sentry-dsn.ts` | web-cn 运行时 | 两把都空则不上报。拒绝 sentry.io。`SENTRY_URL` 同时是构建参数 |
| `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` | `next.config.mjs`（仅构建） | web-cn 的 build args | 令牌留空则不上传 source map。不要写进运行环境 |
| `NEXT_PUBLIC_SHOW_PENDING_LIBRARY` | `rule-library.ts`（构建时写入） | web-cn 的 build args 与 environment | 只有 `true` 才显示待审核规则。留空 = 关闭 |
| `CN_ICP_FILING` | 容器名 `NEXT_PUBLIC_ICP_FILING` | web-cn 的 build args 与 environment | ICP 备案号。留空则页脚显示「待填入」。`NEXT_PUBLIC_ICP_FILING` 是别名 |
| `NEXT_PUBLIC_ALGORITHM_FILING` / `NEXT_PUBLIC_GENERATIVE_AI_FILING` / `NEXT_PUBLIC_PSB_FILING` / `NEXT_PUBLIC_MPS_FILING` / `NEXT_PUBLIC_MPS_FILING_CODE` / `NEXT_PUBLIC_ICP_LICENSE` / `NEXT_PUBLIC_MODEL_FILING_LIST` | `FilingFooter.tsx`（构建时写入） | web-cn 的 build args 与 environment | 其余备案位。留空则隐藏该槽位，不展示占位文字 |
| `NEXT_PUBLIC_SUPPORT_EMAIL` / `NEXT_PUBLIC_SUPPORT_WECOM_URL` / `NEXT_PUBLIC_SUPPORT_HOTLINE` | `help/page.tsx`（构建时写入） | web-cn 的 build args 与 environment | 三个客服渠道。留空则帮助页引导使用站内工单 |
| `DATABASE_URL` | `prisma.service.ts` | api-cn | 留空则连容器内 `postgres-cn`。设置后覆盖为外部 PostgreSQL，例如阿里云 RDS |
| `CN_TTS_VOICE_FEMALE` / `CN_TTS_VOICE_MALE` | `media-plan.ts` | api-cn | 留空则用代码预设音色，不在 compose 里写音色编号 |
| `ALIYUN_COSYVOICE_API_KEY` / `ALIYUN_BAILIAN_API_KEY` | `media-plan.ts` | api-cn | 留空则不调用 CosyVoice，语音识别退回浏览器 |
| `CN_SLIDE_VIDEO` | `media-plan.ts` | api-cn | 只有 `on` 才尝试图文配音合成 |
| `COMPLIANCE_CANDIDATE_RULES` | `domestic-candidate-rules.ts` | api-cn | 只有 `preview` 才打开候选规则预览 |
| `LIBRARY_FRESHNESS_ENABLED` / `LIBRARY_PROMOTE_GATE` / `LIBRARY_DATA_DIR` / `LIBRARY_SHOW_PENDING` | `runtime/api` library | api-cn | 默认关闭。留空保持关闭 |
| `GROWTH_RAG_ENABLED` / `GROWTH_RAG_EVAL_PASSED` / `GROWTH_RAG_MIN_COVERAGE` | growth-rag | api-cn | 默认关闭。覆盖率留空则用代码默认 0.3 |
| `GROWTH_EMBEDDING_PROVIDER` / `GROWTH_EMBEDDING_URL` / `GROWTH_RERANKER_PROVIDER` / `GROWTH_RERANKER_URL` | embedder、reranker | api-cn | 留空则不走 bge。有百炼密钥时走 text-embedding-v4 与 qwen3-rerank |
| `GROWTHBOOK_ENABLED` / `GROWTHBOOK_API_HOST` / `GROWTHBOOK_CLIENT_KEY` | `growthbook.client.ts` | api-cn | 默认关闭 |
| `BAIDU_PUSH_ENABLED` / `BAIDU_PUSH_SITE` / `BAIDU_PUSH_TOKEN` | `baidu-push.service.ts` | api-cn | 默认关闭 |
| `GEO_MONITOR_ENABLED` | `geo-monitor.ts` | api-cn | 只有 `1` 才记录 |
| `SIL_ENABLED` / `SIL_AUTO_PROMOTE_INTERNAL` / `SIL_RADAR_QUERIES` | self-improve | api-cn | 默认关闭 |
| `POLICY_REVIEWERS` / `WECOM_CORP_ID` / `WECOM_AGENT_ID` / `WECOM_APP_SECRET` | `approval.ts` | api-cn | 审核人留空 = 无人可批准。不要在仓库里写姓名 |
| `FENFAXIA_PUBLISH_RECEIVER_ENABLED` / `OPENCLAW_FENFAXIA_API_TOKEN` | template-page receiver | api-cn | 默认关闭。令牌不能与 JWT 等其他密钥相同 |
| `FENFAXIA_BULK_MODEL` / `FENFAXIA_BULK_FALLBACK_MODEL` / `FENFAXIA_TITLE_MODEL` / `FENFAXIA_REVIEW_MODEL` | `ai.service.ts` | api-cn | 留空用代码里的模型 ID，不在 compose 里写死 |
| `AI_MAX_CONCURRENT_PER_TENANT` | `ai-concurrency.interceptor.ts` | api-cn | 留空则每租户并发 2 |
| `AUTH_THROTTLE_PER_MIN` | `auth.controller.ts` | api-cn | 留空则邮箱登录每分钟 30 次。合法范围 1–300 |
| `MINIMAX_CN_API_KEY` | `minimax-video.ts` / `clip-stt.ts` | api-cn | 国内短视频与长视频口播转写密钥。留空则生产环境不能生成短视频，切片会返回中文未配置说明 |
| `CLIP_DAILY_COST_CAP_CNY` | `clip-cost.ts` | api-cn | 智能切片每日费用上限，留空则 20 元 |
| `CLIP_STT_CNY_PER_MINUTE` / `CLIP_RENDER_CNY_PER_CLIP` | `clip-cost.ts` | api-cn | 按分钟转写与按片段成片计费，留空用代码默认 |
| `CLIP_VIDEO_MAX_BYTES` | `clip.service.ts` | api-cn | 上传长视频大小上限，留空则沿用 VIDEO_MAX_BYTES 或 80MB |
| `VIDEO_STORE_DIR` | `video-persist.ts` | api-cn | 本地持久化目录。compose 默认 `/app/data/persisted-videos`，并挂 `video_cn_data` |
| `VIDEO_PUBLIC_BASE_URL` / `MEDIA_PUBLIC_BASE_URL` | `video-persist.ts` | api-cn | 持久化视频的绝对地址前缀。compose 默认 `https://$CN_DOMAIN` |
| `ALIYUN_OSS_ACCESS_KEY_ID` / `ALIYUN_OSS_ACCESS_KEY_SECRET` / `ALIYUN_OSS_BUCKET` / `ALIYUN_OSS_ENDPOINT` 或 `ALIYUN_OSS_REGION` | `object-persist.ts` / `video-persist.ts` | api-cn | 配齐后上传阿里云 OSS。缺一项则走本地目录。密钥只放服务器 |
| `ALIYUN_OSS_PUBLIC_BASE_URL` / `ALIYUN_OSS_PREFIX` | `object-persist.ts` / `video-persist.ts` | api-cn | 可选。公开访问前缀与对象前缀。视频默认 `videos`，配图固定 `images/` |
| `IMAGE_STORE_DIR` | `object-persist.ts` | api-cn | 未配置 OSS 时，AI 配图写入该目录并由 `/api/v1/ai/media/` 提供。compose 默认 `/app/data/generated-media` |

### 读了但没有透传空字符串

这些变量代码会读，但 compose 若传入空字符串会盖掉代码默认值（变成空路径、0 元预算或空模型名）。因此不进 compose。要改时先让代码把空字符串当成未设置。

| 变量 | 原因 |
| --- | --- |
| `JWT_EXPIRES_IN` | 空字符串会取代默认 `7d` |
| `AI_TENANT_DAILY_BUDGET_CNY` | 空字符串会变成 0，盖掉默认 140。额度待运营确认，这里不改数字 |
| `QWEN_MODEL` / `DEEPSEEK_MODEL` / `DASHSCOPE_IMAGE_MODEL` / `DASHSCOPE_VIDEO_MODEL` / `ARK_IMAGE_MODEL` / `ARK_VIDEO_MODEL` / `DASHSCOPE_IMAGE_POLL_ATTEMPTS` / `DASHSCOPE_IMAGE_POLL_INTERVAL_MS` | 空字符串会盖掉代码默认 |
| `SIL_DATA_DIR` / `SIL_APPROVAL_TIMEOUT_HOURS` / `SIL_MAX_PROPOSALS` / `SIL_BULK_MODEL` / `SIL_JUDGE_MODEL` / `SIL_EMBEDDING_MODEL` | 同上 |
| `REDIS_DB` | 空字符串不是合法库号 |

国内栈继续不注入 `OPENROUTER_*`、`FAL_API_KEY`、`C2PA_*`、`CN_IMAGE_TEST_*`、`AI_LOCAL_STUB`、`DEV_LOGIN_PASSWORD`、`USE_MOCK_REDIS`。
