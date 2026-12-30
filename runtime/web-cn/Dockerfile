FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm config set fetch-retries 5 \
    && npm config set fetch-retry-mintimeout 20000 \
    && npm config set fetch-retry-maxtimeout 120000 \
    && npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# 这些 NEXT_PUBLIC_ 变量在 next build 时写进页面。镜像跑起来之后再改环境变量，
# 不会改已经打进包里的页脚和客服文案，所以必须用构建参数传入。
# 留空则页面继续显示「待填入」。这里不写备案号、客服邮箱或热线。
ARG NEXT_PUBLIC_ICP_FILING=
ARG NEXT_PUBLIC_ALGORITHM_FILING=
ARG NEXT_PUBLIC_GENERATIVE_AI_FILING=
ARG NEXT_PUBLIC_PSB_FILING=
ARG NEXT_PUBLIC_MPS_FILING=
ARG NEXT_PUBLIC_MPS_FILING_CODE=
ARG NEXT_PUBLIC_ICP_LICENSE=
ARG NEXT_PUBLIC_MODEL_FILING_LIST=
ARG NEXT_PUBLIC_SUPPORT_EMAIL=
ARG NEXT_PUBLIC_SUPPORT_WECOM_URL=
ARG NEXT_PUBLIC_SUPPORT_HOTLINE=
# 待审核规则库只在显式为 true 时显示。不传则关闭。
ARG NEXT_PUBLIC_SHOW_PENDING_LIBRARY=
ENV NEXT_PUBLIC_ICP_FILING=$NEXT_PUBLIC_ICP_FILING \
    NEXT_PUBLIC_ALGORITHM_FILING=$NEXT_PUBLIC_ALGORITHM_FILING \
    NEXT_PUBLIC_GENERATIVE_AI_FILING=$NEXT_PUBLIC_GENERATIVE_AI_FILING \
    NEXT_PUBLIC_PSB_FILING=$NEXT_PUBLIC_PSB_FILING \
    NEXT_PUBLIC_MPS_FILING=$NEXT_PUBLIC_MPS_FILING \
    NEXT_PUBLIC_MPS_FILING_CODE=$NEXT_PUBLIC_MPS_FILING_CODE \
    NEXT_PUBLIC_ICP_LICENSE=$NEXT_PUBLIC_ICP_LICENSE \
    NEXT_PUBLIC_MODEL_FILING_LIST=$NEXT_PUBLIC_MODEL_FILING_LIST \
    NEXT_PUBLIC_SUPPORT_EMAIL=$NEXT_PUBLIC_SUPPORT_EMAIL \
    NEXT_PUBLIC_SUPPORT_WECOM_URL=$NEXT_PUBLIC_SUPPORT_WECOM_URL \
    NEXT_PUBLIC_SUPPORT_HOTLINE=$NEXT_PUBLIC_SUPPORT_HOTLINE \
    NEXT_PUBLIC_SHOW_PENDING_LIBRARY=$NEXT_PUBLIC_SHOW_PENDING_LIBRARY
# 构建期上传 source map 只用境内自建 Sentry。令牌留空则不上传。
# 这些变量只存在于构建阶段，不会进入下面的运行镜像。
ARG SENTRY_URL=
ARG SENTRY_ORG=
ARG SENTRY_PROJECT=
ARG SENTRY_AUTH_TOKEN=
ENV SENTRY_URL=$SENTRY_URL
ENV SENTRY_ORG=$SENTRY_ORG
ENV SENTRY_PROJECT=$SENTRY_PROJECT
ENV SENTRY_AUTH_TOKEN=$SENTRY_AUTH_TOKEN
# 国内版不连 Supabase（境外数据库）：登录、账号、素材一律经 api-cn。
# 原来这里要求构建时提供 Supabase 地址与匿名公钥，否则拒绝构建——
# 等于国内版必须接一个境外数据库才能打包。
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# ffmpeg 是视频拼接（/api/ai/merge-videos、/api/video/generate）的运行时依赖。
# fluent-ffmpeg 只是 npm 侧的调用壳子，真正干活的是系统二进制 ——
# 此前镜像里没装，这两个端点上线即不可用。
RUN apk add --no-cache wget dumb-init ffmpeg && addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:3000/login >/dev/null || exit 1
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.js"]
