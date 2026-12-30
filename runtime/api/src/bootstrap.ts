import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

/** Default JSON / urlencoded body limit. MiniMax HD image packs exceed Express's 100kb default. */
export const DEFAULT_HTTP_BODY_LIMIT = '15mb';

/**
 * 微信开放平台推送是 XML。body-parser 的 type-is 会把
 * `text/xml`、`application/xml` 以及带 `;charset=utf-8` 的同类头都匹配上。
 * 只解析这些类型，JSON / urlencoded / 支付回调原始验签不受影响。
 */
export const WECHAT_XML_BODY_TYPES = ['text/xml', 'application/xml', '*/xml'];

export function httpBodyLimit(): string {
  const raw = (process.env.HTTP_BODY_LIMIT || DEFAULT_HTTP_BODY_LIMIT).trim();
  return raw || DEFAULT_HTTP_BODY_LIMIT;
}

/**
 * Nest's default parsers stay at 100kb. Call this after create() and before
 * init()/listen(), with `bodyParser: false`, so the raised limit is the one
 * that actually runs. rawBody stays enabled for WeChat / billing signatures.
 */
export function configureHttpBodyParser(app: INestApplication): void {
  const limit = httpBodyLimit();
  const expressApp = app as NestExpressApplication;
  expressApp.useBodyParser('json', { limit });
  expressApp.useBodyParser('urlencoded', { extended: true, limit });
  expressApp.useBodyParser('text', {
    limit,
    defaultCharset: 'utf-8',
    type: WECHAT_XML_BODY_TYPES,
  });
}

/**
 * 不带 `api/v1` 前缀的路径。
 *
 * 容器健康检查（Dockerfile HEALTHCHECK 与 compose healthcheck）打的是 `/health/ready`。
 * 原来这里只排除了 `health`，而 compose 打的是 `/api/v1/health/ready` —— 两个都不存在，
 * 永远 404：api-cn 永远 unhealthy，`depends_on: service_healthy` 的 web-cn 与网关
 * 于是**一个都不会启动**。
 */
export const UNPREFIXED_PATHS = ['health', 'health/ready', 'docs'];

/**
 * 反向代理层数：浏览器 → Caddy → web-cn（Next 路由转发）→ api。
 * Caddy 把真实客户端地址追加进 X-Forwarded-For，Next 原样转发；api 只信任最近一跳，
 * 于是 req.ip 取到的是 Caddy 追加的那一个——客户端自己伪造的前缀不起作用。
 * 不设这个的话，限流看到的永远是 web-cn 容器的地址：全站所有人共用一个额度。
 */
export const TRUSTED_PROXY_HOPS = 1;

export function configureApp(app: INestApplication, corsOrigins: string[]): void {
  (app as NestExpressApplication).set?.('trust proxy', TRUSTED_PROXY_HOPS);
  app.setGlobalPrefix('api/v1', { exclude: UNPREFIXED_PATHS });
  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
}
