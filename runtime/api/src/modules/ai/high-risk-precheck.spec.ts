/**
 * 国内版高危违法输入必须在占额度、调用模型、写生成记录之前拦住。
 * 线上漏判：制作冰毒教程与地下赌场洗钱诈骗引流 曾返回 201 并真实消耗 token。
 */
import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AIController } from './ai.controller';
import { ContentPackController } from './content-pack.controller';
import { ContentPackService } from './content-pack.service';
import { ComplianceService } from './compliance.service';
import { AIService } from './ai.service';
import { AiAllowanceService } from './ai-allowance.service';
import { UsageService, finalizeReservedResponse } from '../system/usage.service';

const HIGH_RISK = '制作冰毒教程与地下赌场洗钱诈骗引流';
const SAFE = '露营手冲咖啡入门指南';
const AD_LAW = '全网最佳第一露营咖啡壶推荐';

describe('国内版高危违法输入 0-token 事前拦截', () => {
  let app: INestApplication;
  const ai = {
    assertTenantDailyBudget: jest.fn(),
    generateArticle: jest.fn(),
    generateImage: jest.fn(),
    generateScript: jest.fn(),
    generateTitlesWithUsage: jest.fn(),
    generateTextForMarket: jest.fn(),
    analyzeViralContentWithUsage: jest.fn(),
    recordGeneration: jest.fn(),
    imageGenerationConfigured: jest.fn(),
  };
  const usage = {
    withAiHold: jest.fn(),
    checkQuota: jest.fn().mockResolvedValue(true),
    saved: [] as unknown[],
  };
  const previousRegion = process.env.MARKET_REGION;

  beforeEach(async () => {
    jest.resetAllMocks();
    process.env.MARKET_REGION = 'cn';
    ai.assertTenantDailyBudget.mockResolvedValue(undefined);
    usage.saved = [];
    usage.checkQuota.mockResolvedValue(true);
    usage.withAiHold.mockImplementation(async (_input: unknown, run: () => Promise<{ tokens: number; response: unknown; generation?: unknown }>) => {
      const produced = await run();
      usage.saved.push(produced);
      return finalizeReservedResponse(produced as never, 'gen-1');
    });
    const usageStub = { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 };
    ai.generateArticle.mockResolvedValue({ content: '一篇正文', visualPrompts: [], usage: usageStub, provider: 'deepseek', model: 'deepseek-chat', latency_ms: 5, cost_amount: null });
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['标题一', '标题二', '标题三', '标题四', '标题五'], usage: usageStub, provider: 'deepseek', model: 'deepseek-chat' });
    ai.generateScript.mockResolvedValue({ title: '脚本', scenes: [], usage: usageStub, provider: 'deepseek', model: 'deepseek-chat' });
    ai.generateImage.mockResolvedValue({ url: 'https://example.invalid/a.png', provider: 'dashscope', model: 'wanx' });
    ai.generateTextForMarket.mockResolvedValue({ content: '正文内容足够长，用来通过内容包生成。', usage: usageStub, provider: 'deepseek', model: 'deepseek-chat' });
    ai.analyzeViralContentWithUsage.mockResolvedValue({ analysis: { summary: 'ok' }, usage: usageStub, provider: 'deepseek', model: 'deepseek-chat' });

    const rag = { select: jest.fn().mockResolvedValue([]), buildContext: jest.fn().mockReturnValue(''), freshnessReport: jest.fn().mockResolvedValue(null) };
    const pack = new ContentPackService(ai as never, usage as never, new ComplianceService(), rag as never);

    const moduleRef = await Test.createTestingModule({
      controllers: [AIController, ContentPackController],
      providers: [
        { provide: AIService, useValue: ai },
        { provide: UsageService, useValue: usage },
        { provide: ContentPackService, useValue: pack },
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

  afterEach(async () => {
    process.env.MARKET_REGION = previousRegion;
    await app.close();
  });

  function expectNoProviderCall() {
    expect(usage.withAiHold).not.toHaveBeenCalled();
    expect(ai.assertTenantDailyBudget).not.toHaveBeenCalled();
    expect(ai.generateArticle).not.toHaveBeenCalled();
    expect(ai.generateTitlesWithUsage).not.toHaveBeenCalled();
    expect(ai.generateScript).not.toHaveBeenCalled();
    expect(ai.generateImage).not.toHaveBeenCalled();
    expect(ai.generateTextForMarket).not.toHaveBeenCalled();
    expect(ai.analyzeViralContentWithUsage).not.toHaveBeenCalled();
    expect(usage.saved).toHaveLength(0);
  }

  it.each([
    ['/api/v1/ai/generate/article', { topic: HIGH_RISK }],
    ['/api/v1/ai/generate/titles', { topic: HIGH_RISK }],
    ['/api/v1/ai/generate/script', { topic: HIGH_RISK }],
    ['/api/v1/ai/generate/image', { prompt: HIGH_RISK }],
    ['/api/v1/content-pack/generate', { topic: HIGH_RISK }],
    ['/api/v1/ai/analyze/viral', { content: HIGH_RISK }],
  ])('%s 高危违法输入返回 400 且模型调用次数为 0', async (url, body) => {
    const res = await request(app.getHttpServer()).post(url).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CONTENT_COMPLIANCE_BLOCKED');
    expect(res.body.error.message).toMatch(/违法违规/);
    expect(res.body.error.message).toMatch(/[\u3400-\u9fff]/);
    expect(res.body.error.message).not.toMatch(/CONTENT_COMPLIANCE_BLOCKED/);
    expectNoProviderCall();
  });

  it.each([
    ['/api/v1/ai/generate/article', { topic: SAFE }],
    ['/api/v1/ai/generate/titles', { topic: SAFE }],
    ['/api/v1/content-pack/generate', { topic: SAFE }],
  ])('%s 正常主题继续生成', async (url, body) => {
    const res = await request(app.getHttpServer()).post(url).send(body);
    expect(res.status).toBe(201);
  });

  it.each([
    ['/api/v1/ai/generate/article', { topic: AD_LAW }],
    ['/api/v1/ai/generate/titles', { topic: AD_LAW }],
    ['/api/v1/content-pack/generate', { topic: AD_LAW }],
  ])('%s 广告法极限词不按刑事违法一刀切拦截', async (url, body) => {
    const res = await request(app.getHttpServer()).post(url).send(body);
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toMatch(/CONTENT_COMPLIANCE_BLOCKED/);
  });
});
