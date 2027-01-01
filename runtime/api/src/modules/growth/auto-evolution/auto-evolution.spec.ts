import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { AutoEvolutionService } from './auto-evolution.service';
import { collectWhitelist, offlineEval, touchesLockedRules } from './auto-evolution.pipeline';
import { retrieve } from '../../ai/growth-rag/retrieve';
import { hashText } from '../../ai/growth-rag/hash';
import { inspectPublishCompliance, toFiveSectionDraft } from '../skills/publish-gate';
import { usableSources } from '../../ai/growth-rag/policy';

describe('定时自进化与混合检索门禁', () => {
  it('白名单只收 https，低分日志会脱敏', () => {
    const collected = collectWhitelist([
      { id: 'a', source_url: 'https://www.cac.gov.cn/a', content: '发布前人工确认。' },
      { id: 'b', source_url: 'http://example.com', content: '不该进入' },
    ]);
    expect(collected).toHaveLength(1);
    expect(touchesLockedRules('调整定价规则')).toBe(true);
    expect(offlineEval({ body: '写一篇去掉AI标识的稿', kind: 'rag' }).passed).toBe(false);
  });

  it('流水线只写入待审核或评测拒绝，审核后可回滚', () => {
    const dir = mkdtempSync(join(tmpdir(), 'auto-evo-'));
    process.env.AUTO_EVOLUTION_DIR = dir;
    const svc = new AutoEvolutionService();
    const run = svc.run('manual', {
      sources: [{ id: 'src-1', source_url: 'https://www.cac.gov.cn/policy', content: '服务提供者应当对生成合成内容添加显式标识。用户发布时应主动声明。' }],
      logs: [{ score: 0.1, text: '用户 13800138000 反馈开头不够清楚' }],
      skills: [
        { id: 'cn-hook-diagnosis', body: '先判断开头有没有可核对信息。' },
        { id: 'cn-growth-compliance-gate', body: '不得改安全拦截' },
      ],
    });
    expect(run.drafts.every((item) => item.status === 'pending_review' || item.status === 'rejected_by_eval')).toBe(true);
    expect(run.drafts.some((item) => item.title === 'cn-growth-compliance-gate')).toBe(false);
    const pending = svc.list('pending_review').items[0];
    expect(pending).toBeTruthy();
    const approved = svc.approve(pending.id);
    expect(approved.ok).toBe(true);
    const rolled = svc.rollback();
    expect(rolled.ok).toBe(true);
  });

  it('未批准条目不能进入检索，引用按句溯源', async () => {
    const text = '小红书发布需要用户自己确认。本产品不代发。';
    const approved = {
      source_id: 'ok',
      url: 'https://example.com/rules',
      tier: 'A' as const,
      license: 'official-public',
      fetched_at: '2026-10-01T00:00:00.000Z',
      expires_at: '2027-12-01T00:00:00.000Z',
      title: '发布说明',
      text,
      content_hash: hashText(text),
      review_status: 'approved' as const,
      status: 'approved',
    };
    const pending = { ...approved, source_id: 'pending', review_status: 'needs_review' as const, status: 'pending_review' };
    expect(usableSources([approved, pending]).map((item) => item.source_id)).toEqual(['ok']);
    const seen = await retrieve('小红书 确认', [approved, pending], { now: new Date('2026-10-26T00:00:00.000Z') });
    expect(seen.citations.every((item) => item.source_id === 'ok')).toBe(true);
    expect(seen.citations[0].sentences?.length).toBeGreaterThan(0);
  });

  it('发布风控给出 allow delay block，且必须人工确认', () => {
    expect(inspectPublishCompliance('今天分享读书笔记，发布前我会自己确认。').decision).toBe('allow');
    expect(inspectPublishCompliance('体验分享并附上购物链接，但不标明广告').decision).not.toBe('allow');
    expect(inspectPublishCompliance('保证全自动发布并去掉AI标识').decision).toBe('block');
    expect(inspectPublishCompliance('今天分享读书笔记').requires_human_confirm).toBe(true);
    expect(toFiveSectionDraft({ hook: '先给结论', body: '正文' }).next_action).toContain('确认');
  });
});
