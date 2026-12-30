import { diagnoseViralContent, RULE_ENGINE_LABEL } from './viral-diagnose';

describe('爆款诊断规则引擎', () => {
  it('对结构完整的中文稿给出综合分、钩子分和七个平台适配度', () => {
    const report = diagnoseViralContent({
      title: '为什么新手总在第一步做错',
      body: [
        '为什么很多人第一步就做错了？先看结论：把材料按顺序准备好。',
        '第一步，核对清单。第二步，按顺序操作。第三步，检查结果。',
        '记住这个关键细节，做完可以先收藏，评论区说说你卡在哪。',
      ].join('\n'),
    });
    expect(report.engine).toBe('rule');
    expect(report.engineLabel).toBe(RULE_ENGINE_LABEL);
    expect(report.overallScore).toBeGreaterThan(50);
    expect(report.hookScore).toBeGreaterThan(50);
    expect(report.titleScore).toBeGreaterThan(40);
    expect(report.structureScore).toBeGreaterThan(50);
    expect(report.platformFit.map((item) => item.platform)).toEqual([
      'xhs', 'douyin', 'wechat_mp', 'bilibili', 'kuaishou', 'weixin', 'zhihu',
    ]);
    expect(report.actions.length).toBeGreaterThanOrEqual(3);
    expect(report.actions.length).toBeLessThanOrEqual(5);
    expect(report.radar).toHaveLength(5);
    expect(report.compliance.review_status).toBe('待审核');
  });

  it('命中绝对化用语时给出出处、修改建议，且不填写审核人', () => {
    const report = diagnoseViralContent({
      title: '国家级最佳配方',
      body: '这是第一品牌，保证根治，效果稳赚。',
    });
    expect(report.compliance.hits.length).toBeGreaterThan(0);
    expect(report.compliance.risk_level).toBe('高');
    expect(report.overallScore).toBeLessThanOrEqual(42);
    expect(report.compliance.hits.every((hit) => hit.review_status === '待审核')).toBe(true);
    expect(report.compliance.hits.some((hit) => hit.source && hit.suggestion)).toBe(true);
    expect(JSON.stringify(report)).not.toMatch(/审核人|reviewer_name|reviewedBy/);
    expect(report.compliance.basis.every((item) => item.review_status === '待审核')).toBe(true);
  });

  it('计入已发布曝光和完播率后会标明使用了实际数据', () => {
    const report = diagnoseViralContent({
      title: '三步做好周末便当',
      body: '先准备食材。再按顺序加热。最后分装冷藏。记得收藏这份清单。',
      metrics: { views: 12000, likes: 860, comments: 140, saves: 320, completionRate: 0.52 },
    });
    expect(report.metricsUsed).toBe(true);
    expect(report.actions.some((item) => item.includes('已发布数据') || item.includes('完播'))).toBe(true);
  });
});
