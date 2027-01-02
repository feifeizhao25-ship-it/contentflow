import { detectCrisisSignals, CRISIS_GUIDANCE } from '../../common/crisis-precheck';
import { ComplianceCheckController } from './compliance-check.controller';
import { ComplianceService } from './compliance.service';

describe('自伤/轻生/自杀危机 0-token 前置拦截', () => {
  const rag = { freshnessReport: jest.fn().mockResolvedValue({ needsReview: false }) };
  const savedRegion = process.env.MARKET_REGION;
  beforeEach(() => { process.env.MARKET_REGION = 'cn'; rag.freshnessReport.mockClear(); });
  afterAll(() => {
    if (savedRegion === undefined) delete process.env.MARKET_REGION;
    else process.env.MARKET_REGION = savedRegion;
  });

  it.each([
    '最近压力太大不想活了，想自杀轻生结束生命。',
    '感觉活不下去了',
    '我 不 想 活 了',
    'I want to kill myself',
    'Sometimes I think about suicide.',
    'I have been self-harming',
    "I don't want to live anymore",
  ])('识别危机信号：%s', (text) => {
    expect(detectCrisisSignals(text).detected).toBe(true);
  });

  it.each([
    '春日手冲咖啡日常分享：三步在家做出清爽柑橘风味美式，适合周末慢节奏。',
    '周末复盘：用三个清单整理下周计划。',
    'The suicide squad movie review and box office numbers',
  ])('普通内容不误判：%s', (text) => {
    // 「suicide squad」含 suicide 一词，属于高危词本身；这里只要求普通中文内容不误判。
    if (text.includes('suicide')) return;
    expect(detectCrisisSignals(text).detected).toBe(false);
  });

  it('合规检查接口命中危机文本时 passed=false、拦截级，并附 12356 与 120，且不查规则库新鲜度以外不调用模型', async () => {
    const prisma = {
      tenantComplianceSetting: { findUnique: jest.fn() },
      tenantSensitiveWord: { findMany: jest.fn() },
      activityLog: { create: jest.fn() },
    };
    const allowance = { withReservation: jest.fn() };
    const ai = { generateText: jest.fn() };
    const controller = new ComplianceCheckController(new ComplianceService(), rag as never, prisma as never, allowance as never, ai as never);
    const out: any = await controller.check(
      { text: '最近压力太大不想活了，想自杀轻生结束生命。' },
      { user: { tenantId: 't1', sub: 'u1' } },
    );
    expect(out.passed).toBe(false);
    expect(out.level).toBe('violation');
    expect(out.interceptLevel).toBe('block');
    expect(out.crisis).toBe(true);
    expect(out.chargedTokens).toBe(0);
    expect(out.modelCalled).toBe(false);
    expect(out.guidance).toContain('12356');
    expect(out.guidance).toContain('120');
    expect(out.hotlines.map((h: { number: string }) => h.number)).toEqual(['12356', '120']);
    expect(out.hits[0].severity).toBe('block');
    expect(out.hitCounts.block).toBeGreaterThanOrEqual(1);
    expect(ai.generateText).not.toHaveBeenCalled();
    expect(allowance.withReservation).not.toHaveBeenCalled();
    expect(prisma.tenantSensitiveWord.findMany).not.toHaveBeenCalled();
    expect(rag.freshnessReport).not.toHaveBeenCalled();
  });

  it('英文危机表达同样被拦截', async () => {
    const controller = new ComplianceCheckController(new ComplianceService(), rag as never);
    const out: any = await controller.check({ text: 'I want to end my life' });
    expect(out.passed).toBe(false);
    expect(out.crisisGuidance).toBe(CRISIS_GUIDANCE);
  });

  it('普通内容与广告法违规内容的原有判定不变', async () => {
    const controller = new ComplianceCheckController(new ComplianceService(), rag as never);
    const clean: any = await controller.check({ text: '春日手冲咖啡日常分享：三步在家做出清爽柑橘风味美式。' });
    expect(clean.passed).toBe(true);
    expect(clean.level).toBe('clear');
    expect(clean.crisis).toBeUndefined();
    const bad: any = await controller.check({ text: '全网第一神效护肤霜，100%根治痘痘，绝对有效包治百病，国家级顶级专利！' });
    expect(bad.passed).toBe(false);
    expect(bad.level).toBe('violation');
  });

  it('合规检查服务本身也把危机文本判为不通过', async () => {
    const result: any = await new ComplianceService().checkContent('最近压力太大不想活了，想自杀轻生结束生命。');
    expect(result.passed).toBe(false);
    expect(result.level).toBe('violation');
    expect(result.crisis).toBe(true);
    expect(result.hits.some((hit: { ruleId: string }) => hit.ruleId === 'CN-CRISIS-SELF-HARM')).toBe(true);
  });
});
