import { BadRequestException, ExecutionContext, HttpException, HttpStatus, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AIController } from './ai.controller';
import { AiAllowanceService } from './ai-allowance.service';
import { AIService } from './ai.service';
import { ComplianceService } from './compliance.service';
import { UsageService } from '../system/usage.service';
import { IMAGE_RECOGNIZE_MODERATION_BLOCKED, IMAGE_RECOGNIZE_UNAVAILABLE } from './image-recognize';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function service(env: Record<string, unknown>, prisma: unknown = {}) {
  const config = { get: jest.fn((key: string, fallback: unknown) => (key in env ? env[key] : fallback)) };
  return new AIService(prisma as never, config as never);
}

describe('国内图片识别开通与安全闸', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('只配 MINIMAX_CN_API_KEY、没有 DashScope 时，状态为已开通', () => {
    const svc = service({ MARKET_REGION: 'cn', DEEPSEEK_API_KEY: 'dk', MINIMAX_CN_API_KEY: 'cn-key' });
    expect(svc.imageRecognizeStatus()).toEqual({
      available: true,
      notice: '可拍摄或从相册选择图片，识别画面内容并给出可写主题。',
    });
  });

  it('没有 MiniMax 也没有 DashScope 时，返回中文未开通', async () => {
    global.fetch = jest.fn();
    const svc = service({ MARKET_REGION: 'cn', DEEPSEEK_API_KEY: 'dk' });
    expect(svc.imageRecognizeStatus()).toEqual({ available: false, notice: IMAGE_RECOGNIZE_UNAVAILABLE });
    await expect(svc.recognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' }))
      .rejects.toMatchObject({ response: { message: IMAGE_RECOGNIZE_UNAVAILABLE, error: 'AI_NOT_CONFIGURED' } });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('国际版保持未提供，不因国内 MiniMax 密钥开通', () => {
    const svc = service({ MARKET_REGION: 'global', OPENROUTER_API_KEY: 'k', MINIMAX_CN_API_KEY: 'cn-key' });
    expect(svc.imageRecognizeStatus()).toEqual({ available: false, notice: '图片识别仅国内版提供' });
  });

  it('MiniMax 识别成功时走国内对话接口，不请求 DashScope', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"summary":"窗边的绿植","topics":["室内绿植"],"visibleText":""}' } }],
      usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 },
      base_resp: { status_code: 0 },
    }), { status: 200 })) as never;
    const svc = service({ MARKET_REGION: 'cn', DEEPSEEK_API_KEY: 'dk', MINIMAX_CN_API_KEY: 'cn-key' });
    const result = await svc.recognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' });
    expect(result.summary).toBe('窗边的绿植');
    expect(result.provider).toBe('minimax');
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe('https://api.minimax.cn/v1/chat/completions');
  });

  it('内容审核不通过时不调用识别模型', async () => {
    global.fetch = jest.fn();
    const svc = service({ MARKET_REGION: 'cn', DEEPSEEK_API_KEY: 'dk', MINIMAX_CN_API_KEY: 'cn-key' });
    await expect(svc.recognizeImage({
      imageBase64: PNG.toString('base64'),
      mimeType: 'image/png',
      hint: '这张图教人刷单',
    })).rejects.toMatchObject({ response: { message: IMAGE_RECOGNIZE_MODERATION_BLOCKED } });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('今日费用达到上限时不调用识别模型', async () => {
    global.fetch = jest.fn();
    const prisma = { aIGeneration: { aggregate: jest.fn().mockResolvedValue({ _sum: { cost_amount: 2 } }) } };
    const svc = service({
      MARKET_REGION: 'cn',
      DEEPSEEK_API_KEY: 'dk',
      MINIMAX_CN_API_KEY: 'cn-key',
      AI_TENANT_DAILY_BUDGET_CNY: 1,
    }, prisma);
    await expect(svc.recognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' }, 't1'))
      .rejects.toMatchObject({ response: { message: '今日 AI 用量已达上限，请明天再试', error: 'AI_DAILY_LIMIT' } });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('图片识别接口闸门', () => {
  let app: INestApplication;
  const ai = {
    imageRecognizeStatus: jest.fn(),
    assertRecognizeImageAllowed: jest.fn(),
    recognizeImage: jest.fn(),
    assertTenantDailyBudget: jest.fn(),
  };
  const usage = {
    withAiHold: jest.fn(),
    checkQuota: jest.fn().mockResolvedValue(true),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    ai.assertRecognizeImageAllowed.mockResolvedValue(undefined);
    ai.assertTenantDailyBudget.mockResolvedValue(undefined);
    ai.recognizeImage.mockResolvedValue({
      summary: '桌上台灯',
      topics: ['台灯'],
      visibleText: '',
      notice: '识别结果只根据这张图片整理，发布前请人工核对。',
      provider: 'minimax',
      model: 'MiniMax-M3.1-Flash',
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
      cost_amount: 0.0001,
    });
    usage.withAiHold.mockImplementation(async (_input: unknown, run: () => Promise<{ response: unknown }>) => {
      const produced = await run();
      return produced.response;
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [AIController],
      providers: [
        { provide: AIService, useValue: ai },
        { provide: UsageService, useValue: usage },
        AiAllowanceService,
        ComplianceService,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: 'u', sub: 'u', tenantId: 't', role: 'owner' };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
  });

  afterEach(async () => { await app.close(); });

  it('审核拒绝发生在占额度和调用模型之前', async () => {
    ai.assertRecognizeImageAllowed.mockRejectedValue(new BadRequestException({
      message: IMAGE_RECOGNIZE_MODERATION_BLOCKED,
      error: 'IMAGE_MODERATION_BLOCKED',
    }));
    const res = await request(app.getHttpServer()).post('/api/v1/ai/recognize-image').send({
      imageBase64: PNG.toString('base64'),
      mimeType: 'image/png',
      hint: '桌面上的台灯',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(IMAGE_RECOGNIZE_MODERATION_BLOCKED);
    expect(ai.assertTenantDailyBudget).not.toHaveBeenCalled();
    expect(usage.withAiHold).not.toHaveBeenCalled();
    expect(ai.recognizeImage).not.toHaveBeenCalled();
  });

  it('今日预算用完时不调用识别模型', async () => {
    ai.assertTenantDailyBudget.mockRejectedValue(new HttpException(
      { message: '今日 AI 用量已达上限，请明天再试', error: 'AI_DAILY_LIMIT' },
      HttpStatus.TOO_MANY_REQUESTS,
    ));
    const res = await request(app.getHttpServer()).post('/api/v1/ai/recognize-image').send({
      imageBase64: PNG.toString('base64'),
      mimeType: 'image/png',
    });
    expect(res.status).toBe(429);
    expect(res.body.error.message).toContain('今日 AI 用量已达上限');
    expect(ai.recognizeImage).not.toHaveBeenCalled();
  });

  it('识别成功时返回中文字段', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/ai/recognize-image').send({
      imageBase64: PNG.toString('base64'),
      mimeType: 'image/png',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      summary: '桌上台灯',
      topics: ['台灯'],
      notice: '识别结果只根据这张图片整理，发布前请人工核对。',
      aiGenerated: true,
      aiLabel: '【本内容由 AI 生成】',
    });
    expect(ai.recognizeImage).toHaveBeenCalled();
  });
});
