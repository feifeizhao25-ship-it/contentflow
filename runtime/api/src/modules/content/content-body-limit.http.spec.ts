/**
 * MiniMax HD 内容包保存：POST /contents 会带上约 2.66 MB 的 base64 配图。
 * Express 默认 100kb 会抛 PayloadTooLargeError，过滤器原先把它当成 500。
 * 这里用与 main.ts 相同的 bodyParser: false + configureHttpBodyParser。
 */
import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp, configureHttpBodyParser } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';

describe('POST /contents 请求体上限', () => {
  let app: INestApplication;
  const previousRegion = process.env.MARKET_REGION;
  const previousLimit = process.env.HTTP_BODY_LIMIT;
  const prisma = {
    content: { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn(), create: jest.fn(), update: jest.fn() },
    reviewLog: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    user: { count: jest.fn() },
  };

  async function boot() {
    const moduleRef = await Test.createTestingModule({
      controllers: [ContentController],
      providers: [ContentService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: 'u-me', sub: 'u-me', tenantId: 't-mine', role: 'owner' };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true, bodyParser: false });
    configureHttpBodyParser(app);
    configureApp(app, []);
    await app.init();
  }

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.MARKET_REGION = 'cn';
    prisma.content.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'c-new', ...data }));
  });

  afterEach(async () => {
    if (app) await app.close();
    process.env.MARKET_REGION = previousRegion;
    if (previousLimit === undefined) delete process.env.HTTP_BODY_LIMIT;
    else process.env.HTTP_BODY_LIMIT = previousLimit;
  });

  it('默认 15mb：保存超过 2MB 的内容包成功', async () => {
    delete process.env.HTTP_BODY_LIMIT;
    await boot();
    const image = `data:image/png;base64,${'A'.repeat(2_200_000)}`;
    const payload = {
      title: '春季上新',
      body: '这是一段用于保存的正文。',
      content_type: 'script',
      tags: ['上新'],
      source: 'ai',
      ai_params: { images: [image, image] },
    };
    expect(Buffer.byteLength(JSON.stringify(payload))).toBeGreaterThan(2 * 1024 * 1024);
    const res = await request(app.getHttpServer()).post('/api/v1/contents').send(payload);
    expect(res.status).toBe(201);
    expect(prisma.content.create).toHaveBeenCalledTimes(1);
    expect(prisma.content.create.mock.calls[0][0].data.ai_params.images).toHaveLength(2);
  });

  it('超过上限时返回 413 和中文说明，而不是 500', async () => {
    process.env.HTTP_BODY_LIMIT = '1mb';
    await boot();
    const payload = {
      title: '春季上新',
      body: '这是一段用于保存的正文。',
      content_type: 'script',
      source: 'manual',
      ai_params: { blob: 'B'.repeat(1_200_000) },
    };
    const res = await request(app.getHttpServer()).post('/api/v1/contents').send(payload);
    expect(res.status).toBe(413);
    expect(res.body?.error?.code).toBe('PAYLOAD_TOO_LARGE');
    expect(res.body?.error?.message).toBe('提交的内容太大，请减少图片或附件后再保存。');
    expect(prisma.content.create).not.toHaveBeenCalled();
  });

  it('main.ts 关闭默认 100kb 解析器，并改用可配置的上限', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../main.ts'), 'utf8');
    expect(src).toMatch(/bodyParser:\s*false/);
    expect(src).toMatch(/configureHttpBodyParser/);
    expect(src).toMatch(/rawBody:\s*true/);
  });
});
