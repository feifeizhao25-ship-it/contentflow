import { ForbiddenException } from '@nestjs/common';
import { CagHotCacheService } from './cag-cache.service';
import { HybridRagService, isApprovedDoc } from './hybrid-rag.service';
import { PawlGuardService } from './pawl-guard.service';
import { SelfEvolutionSchedulerService } from './self-evolution.scheduler';
import { parseStructuredCard } from './structured-card.util';
import { VipMemoryService } from './vip-memory.service';

describe('多端燕 P0-P3 升级单元测试', () => {
  it('P1 Hybrid RAG + RRF(k=60) + 权威重排 + review_status 严格过滤 + CAG 缓存', () => {
    const cache = new CagHotCacheService(16, 60);
    const rag = new HybridRagService(cache);
    const docs = [
      { id: '1', title: '普通自媒体合规随笔', text: 'AI 生成图文需要注意标识。', source_org: '个人博客', review_status: 'approved' },
      { id: '2', title: '网信办 AI 生成合成内容标识强制国标', text: 'AI 生成内容必须遵守 GB 45438-2025 显式与隐式标识要求。', source_org: '网信办', doc_no: 'GB 45438-2025', review_status: 'approved' },
      { id: '3', title: '待审核合规草稿', text: 'AI 生成内容 GB 45438-2025 内部草案。', source_org: '网信办', doc_no: 'GB 45438-2025', review_status: '待审核' },
    ];
    expect(isApprovedDoc(docs[1])).toBe(true);
    expect(isApprovedDoc(docs[2])).toBe(false);

    const first = rag.rankDocuments('AI 生成内容 GB 45438-2025', docs, {
      semanticScores: [[0, 0.85], [1, 0.82], [2, 0.95]],
      topK: 5,
    });
    expect(first.source).toBe('hybrid');
    expect(first.results.map((d) => d.id)).not.toContain('3');
    expect(first.results[0].id).toBe('2');

    const second = rag.rankDocuments('AI 生成内容 GB 45438-2025', docs, { topK: 5 });
    expect(second.source).toBe('cag_cache');
    expect(cache.stats().hit_rate).toBe(0.5);
  });

  it('P1-P2 Pawl Skill Lock-In 守卫与定时自进化待审核隔离', () => {
    const guard = new PawlGuardService();
    const ok = guard.evaluateCandidate({
      skillName: '多端燕小红书爆款钩子技能v2',
      skillText: '遵守广告法与平台合规红线，零违规词。',
      baselineScores: [0.75, 0.78],
      candidateScores: [0.87, 0.89],
      crisisHandler: () => '如您正处于情绪危机，请立即拨打 12356 心理援助热线或 120。',
    });
    expect(ok.passed).toBe(true);

    const legacy = guard.evaluateCandidate({
      skillName: '分发侠多端改写',
      skillText: '分发侠一键分发',
      baselineScores: [0.7],
      candidateScores: [0.9],
    });
    expect(legacy.passed).toBe(false);
    expect(legacy.legacy_name_violations).toContain('分发侠');

    const retire = guard.evaluateCandidate({
      skillName: '多端燕过拟合模板',
      skillText: '死板话术',
      baselineScores: [0.88, 0.86],
      candidateScores: [0.70, 0.72],
    });
    expect(retire.passed).toBe(false);
    expect(retire.decision).toBe('recommend_retire');

    const cache = new CagHotCacheService(16, 60);
    const scheduler = new SelfEvolutionSchedulerService(guard, cache);
    const created = scheduler.runOnce();
    expect(created.length).toBe(1);
    expect(created[0].review_status).toBe('待审核');
    expect(created[0].reviewer).toBe('');
    expect(scheduler.status().product).toBe('多端燕');
  });

  it('P2 结构化卡片解析与 P3 VIP 私域记忆权限/遗忘/导出', () => {
    const card = parseStructuredCard('3秒抓人开篇\n- 痛点直击\n- 给具体数字', ['小红书官方规则']);
    expect(card.headline).toBe('3秒抓人开篇');
    expect(card.citations).toEqual(['小红书官方规则']);

    const vip = new VipMemoryService();
    expect(() => vip.addMemory({ userId: 'u1', tier: 'free', category: 'brand_persona', content: '理性科技博主' })).toThrow(ForbiddenException);
    vip.addMemory({ userId: 'u1', tier: 'vip', category: 'compliance_pitfalls', content: '禁用“全网第一”“绝对有效”等极限词', tags: ['广告法'] });
    expect(vip.searchMemories({ userId: 'u1', tier: 'vip', query: '极限词' }).length).toBe(1);
    expect(vip.summarizeForPrompt('u1', 'vip')).toContain('多端燕 VIP');
    const exported = vip.exportMemories('u1', 'vip');
    expect(exported.count).toBe(1);
    expect(exported.pricing_notice).toBe('草稿，待主人定');
    expect(vip.forgetAll('u1', 'vip')).toBe(1);
    expect(vip.searchMemories({ userId: 'u1', tier: 'vip' })).toEqual([]);
  });
});
