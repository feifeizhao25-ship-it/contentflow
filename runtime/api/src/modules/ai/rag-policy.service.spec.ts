import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { COMPLIANCE_REVIEW_NOTICE, RagPolicyService } from './rag-policy.service';

describe('domestic evidence selection', () => {
  let directory: string;
  const base = { id: 'a', source_name: '官方资料', source_url: 'https://www.cac.gov.cn/policy', published_at: '2025-03-14', retrieved_at: '2026-09-28', jurisdiction: 'CN', source_tier: 'S', review_status: 'verified', platforms: ['all'], topics: ['all'], content: '已审核摘要' };
  beforeEach(async () => { directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rag-test-')); jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-28T12:00:00Z')); });
  afterEach(async () => { jest.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });
  const service = (age: unknown = 30) => new RagPolicyService({ get: (key: string) => key === 'RAG_POLICY_DIR' ? directory : age } as any);
  const write = (change = {}) => fs.writeFile(path.join(directory, 'a.json'), JSON.stringify({ ...base, ...change }));
  it('accepts current reviewed domestic sources', async () => { await write(); expect(await service().select(['douyin'])).toHaveLength(1); });
  it.each([
    { retrieved_at: '2026-08-23' }, { retrieved_at: '2026-09-29' }, { published_at: '2026-09-29' },
    { retrieved_at: 'invalid' }, { jurisdiction: 'US' }, { review_status: 'unverified' }, { source_tier: 'X' },
    { published: false }, { reviewed_by: 'OpenClaw 自动复核' },
    { source_url: 'https://evil.example.cn/policy' }, { source_url: 'https://www.cac.gov.cn.evil.example/policy' },
    { source_url: 'http://www.cac.gov.cn/policy' }, { source_url: 'https://user@www.cac.gov.cn/policy' },
    { topics: [] }, { platforms: null }, { content: '' },
  ])('rejects invalid evidence %j', async change => { await write(change); expect(await service().select(['douyin'])).toEqual([]); });
  it('requires both platform and topic relevance', async () => {
    await write({ platforms: ['bilibili'], topics: ['all'] });
    expect(await service().select(['douyin'])).toEqual([]);
    expect(await service().select(['bilibili'])).toHaveLength(1);
    await write({ topics: ['广告'] });
    expect(await service().select(['douyin'], '生活')).toEqual([]);
    expect(await service().select(['douyin'], '广告文案')).toHaveLength(1);
  });
  it('international edition never feeds CN/Chinese-language sources into English prompts (I-03)', async () => {
    await write();
    const prev = process.env.MARKET_REGION;
    process.env.MARKET_REGION = 'global';
    try { expect(await service().select(['douyin'])).toEqual([]); expect(service().buildContext([])).toContain('No compliance source has passed'); }
    finally { if (prev === undefined) delete process.env.MARKET_REGION; else process.env.MARKET_REGION = prev; }
    expect(await service().select(['douyin'])).toHaveLength(1);
  });
  it('marks missing evidence as an unreviewed draft constraint', () => { expect(service().buildContext([])).toContain('不要编造平台规则'); });
  it.each([0, -1, 366, 1.5, 'NaN'])('rejects invalid maximum age %s', async age => { await expect(service(age).select()).rejects.toThrow('RAG_MAX_AGE_DAYS'); });
});

describe('合规资料人工复核流程（reviewed_by / reviewed_at）', () => {
  let directory: string;
  const now = Date.parse('2026-10-06T12:00:00Z');
  const base = { id: 'a', source_name: '官方资料', source_url: 'https://www.cac.gov.cn/policy', published_at: '2025-03-14', retrieved_at: '2026-08-23', reviewed_by: null, reviewed_at: null, jurisdiction: 'CN', source_tier: 'S', review_status: 'verified', platforms: ['all'], topics: ['all'], content: '已审核摘要' };
  beforeEach(async () => { directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rag-review-')); jest.spyOn(Date, 'now').mockReturnValue(now); });
  afterEach(async () => { jest.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });
  const service = () => new RagPolicyService({ get: (key: string) => key === 'RAG_POLICY_DIR' ? directory : undefined } as any);
  const write = (change = {}) => fs.writeFile(path.join(directory, 'a.json'), JSON.stringify({ ...base, ...change }));

  it('抓取超过 30 天且没有人工复核：线上不引用，状态报「需要人工复核」', async () => {
    await write();
    expect(await service().select(['douyin'])).toEqual([]);
    const report = await service().freshnessReport(now);
    expect(report.needsReview).toBe(true);
    expect(report.mode).toBe('conservative');
    expect(report.generationAvailable).toBe(true);
    expect(report.notice).toContain(COMPLIANCE_REVIEW_NOTICE);
    expect(report.notice).toContain('生成仍然可用');
    expect(report.userNotice).toContain('更保守');
    expect(report.sources[0]).toMatchObject({ state: 'stale', checkedBy: 'retrieval' });
    expect(report.notice).toContain('超过');
  });

  it('未人工审核且未超过 30 天时，不把原因说成超过 30 天', async () => {
    await write({ review_status: '待审核', published: false, retrieved_at: '2026-10-01T00:00:00Z' });
    const report = await service().freshnessReport(now);
    expect(report.sources[0].state).toBe('unreviewed');
    expect(report.notice).toContain('尚未经人工审核');
    expect(report.notice).not.toContain('超过 30 天');
    expect(report.notice).toContain('生成仍然可用');
  });

  it('有复核人和复核日期：按复核日期计算时效，重新可用', async () => {
    await write({ reviewed_by: '合规专员张某', reviewed_at: '2026-10-01T10:00:00+08:00' });
    expect(await service().select(['douyin'])).toHaveLength(1);
    const report = await service().freshnessReport(now);
    expect(report.needsReview).toBe(false);
    expect(report.mode).toBe('normal');
    expect(report.userNotice).toBeNull();
    expect(report.sources[0]).toMatchObject({ state: 'current', checkedBy: 'review' });
  });

  it.each([
    [{ reviewed_by: '', reviewed_at: '2026-10-01' }, '只改日期、不写复核人'],
    [{ reviewed_by: '张某', reviewed_at: '2026-10-09' }, '复核日期在未来'],
    [{ reviewed_by: '张某', reviewed_at: '2026-08-01' }, '复核日期早于抓取'],
    [{ reviewed_by: '张某', reviewed_at: 'not-a-date' }, '复核日期无效'],
  ])('%j（%s）不算复核，仍然过期', async (change) => {
    await write(change);
    expect(await service().select(['douyin'])).toEqual([]);
    expect((await service().freshnessReport(now)).needsReview).toBe(true);
  });

  it('距到期 ≤ 5 天时提醒运营（warn），过期时报错（error），都带「合规资料复核提醒」', async () => {
    const svc = service();
    const warn = jest.spyOn((svc as any).logger, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn((svc as any).logger, 'error').mockImplementation(() => undefined);
    await write({ reviewed_by: '张某', reviewed_at: '2026-09-10T12:00:00Z' }); // 26 天前，剩 4 天
    let report = await svc.remindOperators(now);
    expect(report.sources[0].state).toBe('due_soon');
    expect(warn.mock.calls.some(([m]) => String(m).includes('[合规资料复核提醒]'))).toBe(true);
    await write();
    report = await svc.remindOperators(now);
    expect(report.sources[0].state).toBe('stale');
    expect(error.mock.calls.some(([m]) => String(m).includes('[合规资料复核提醒]') && String(m).includes(COMPLIANCE_REVIEW_NOTICE))).toBe(true);
  });

  it('仓库里的资料文件都带复核字段，且没有被改成「今天」来骗过时效检查', async () => {
    const dir = path.join(__dirname, '../../../data/rag_cache');
    for (const name of (await fs.readdir(dir)).filter((n) => n.endsWith('.json'))) {
      const record = JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'));
      expect(record).toHaveProperty('reviewed_by');
      expect(record).toHaveProperty('reviewed_at');
      if (record.reviewed_at) expect(String(record.reviewed_by || '').trim()).not.toBe('');
      expect(String(record.reviewed_by ?? '')).not.toMatch(/openclaw|自动复核/i);
    }
  });

  it('OpenClaw 自动复核即使把状态写成 verified，也不能把资料变成已核验', async () => {
    await write({ reviewed_by: 'OpenClaw 自动复核', reviewed_at: '2026-10-01T10:00:00+08:00', review_status: 'verified' });
    expect(await service().select(['douyin'])).toEqual([]);
    expect((await service().freshnessReport(now)).sources[0].checkedBy).toBe('retrieval');
  });

  it('来源写成 source 对象时仍能读出地址，不把四条资料报成字段不可读', async () => {
    const svc = service();
    const warn = jest.spyOn((svc as any).logger, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn((svc as any).logger, 'error').mockImplementation(() => undefined);
    const pages = ['a', 'b', 'c', 'd'].map((id, index) => ({
      id,
      source: { url: `https://www.cac.gov.cn/policy-${index}`, title: `资料${id}` },
      published_at: '2025-03-14',
      retrieved_at: '2026-10-01T00:00:00+08:00',
      jurisdiction: 'CN',
      source_tier: 'S',
      review_status: '待审核',
      published: false,
      platforms: ['all'],
      topics: ['all'],
      content: `摘要${id}`,
    }));
    await Promise.all(pages.map((page) => fs.writeFile(path.join(directory, `${page.id}.json`), JSON.stringify(page))));
    const report = await svc.remindOperators(now);
    expect(report.sources).toHaveLength(4);
    expect(report.sources.every((item) => item.state === 'unreviewed')).toBe(true);
    const logged = [...warn.mock.calls, ...error.mock.calls].map(([message]) => String(message)).join('\n');
    expect(logged).not.toContain('来源字段不完整或无法解析');
    expect(logged).not.toContain('unreadable compliance source fields');
  });

  it('仓库里已启用的合规资料字段可读，启动提醒不再说字段无法解析', async () => {
    const dir = path.join(__dirname, '../../../data/rag_cache');
    const svc = new RagPolicyService({ get: (key: string) => key === 'RAG_POLICY_DIR' ? dir : 30 } as any);
    const warn = jest.spyOn((svc as any).logger, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn((svc as any).logger, 'error').mockImplementation(() => undefined);
    const report = await svc.remindOperators(Date.parse('2026-11-13T00:00:00+08:00'));
    expect(report.sources.length).toBeGreaterThan(0);
    expect(report.sources.some((item) => item.state === 'invalid')).toBe(false);
    const logged = [...warn.mock.calls, ...error.mock.calls].map(([message]) => String(message)).join('\n');
    expect(logged).not.toContain('来源字段不完整或无法解析');
    expect(logged).not.toContain('unreadable compliance source fields');
  });

  it('产品负责人授权后的仓库资料可被生成与合规检查引用，过期专项带时效角标', async () => {
    const dir = path.join(__dirname, '../../../data/rag_cache');
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T00:00:00+08:00'));
    const svc = new RagPolicyService({ get: (key: string) => key === 'RAG_POLICY_DIR' ? dir : 365 } as any);
    const selected = await svc.select(['douyin', 'bilibili', 'all'], 'AI标识广告虚假人设');
    const names = (await fs.readdir(dir)).filter((name) => name.endsWith('.json'));
    expect(names.length).toBe(9);
    for (const name of names) {
      const record = JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'));
      expect(String(record.content ?? '').length).toBeGreaterThan(20);
      expect(record.review_status).toBe('已启用');
      expect(record.authorization_source).toBe('owner_approved');
      expect(record.published).toBe(true);
      expect(record.reviewed_by ?? null).toBeNull();
    }
    expect(selected.length).toBeGreaterThan(0);
    const qinglang = JSON.parse(await fs.readFile(path.join(dir, 'cac-qinglang-false-persona-2026.json'), 'utf8'));
    expect(qinglang.freshness_badge).toBe('已过专项期');
    expect(String(qinglang.expiry_notice)).toContain('时效提示');
  });
});
