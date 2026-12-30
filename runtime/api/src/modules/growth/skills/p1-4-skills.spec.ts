import { TRAFFIC_SKILLS, skillById } from './catalog';
import { renderSkillDraft, runSkillEvals } from './render';
import { inspectPublishCompliance } from './publish-gate';
import { routeSkills } from './skill-router';

const SCENE_SKILLS = [
  { id: 'cn-xhs-viral-note', needles: ['小红书', '爆款图文', '人工确认'] },
  { id: 'cn-douyin-gold3-script', needles: ['抖音', '黄金3秒', '人工确认'] },
  { id: 'cn-mp-deep-article', needles: ['公众号', '深度长文', '人工确认'] },
  { id: 'cn-bilibili-knowledge-video', needles: ['B站', '知识区', '人工确认'] },
  { id: 'cn-channels-private-domain', needles: ['视频号', '私域引流', '合规闸'] },
  { id: 'cn-kuaishou-convert', needles: ['快手', '老铁', '人工确认'] },
  { id: 'cn-zhihu-pro-answer', needles: ['知乎', '专业回答', '人工确认'] },
  { id: 'cn-multiplatform-anti-copy', needles: ['防搬运', '差异化改写', '人工确认'] },
];

describe('P1-4 八大分发技能与合规门禁', () => {
  it('八大场景技能都在目录里，输出结构完整，评测通过', () => {
    expect(TRAFFIC_SKILLS).toHaveLength(29);
    for (const scene of SCENE_SKILLS) {
      const skill = skillById(scene.id);
      expect(skill).toBeTruthy();
      expect(skill!.outputSchema.fields.length).toBeGreaterThan(0);
      const draft = renderSkillDraft(scene.id, { topic: '秋天的读书笔记' });
      expect(draft.refused).toBe(false);
      expect(draft.body).toContain('没有调用模型');
      for (const needle of scene.needles) expect(draft.body).toContain(needle);
      expect(draft.compliance?.review_status).toBe('待审核');
      const evals = runSkillEvals(scene.id);
      expect(evals.failures).toEqual([]);
    }
  });

  it('路由能命中快手和防搬运场景，并附带合规闸', () => {
    const kuaishou = routeSkills({ query: '快手老铁高转化口播', platform: 'kuaishou', plan: 'free' });
    expect(kuaishou.primary?.skill.id).toBe('cn-kuaishou-convert');
    expect(kuaishou.complianceGate.id).toBe('cn-growth-compliance-gate');
    const rewrite = routeSkills({ query: '多平台防搬运差异化改写', platform: 'xhs', plan: 'free' });
    expect(rewrite.primary?.skill.id).toBe('cn-multiplatform-anti-copy');
  });

  it('命中禁用词时返回中文风险等级、待审核出处和修改建议', () => {
    const refused = renderSkillDraft('cn-xhs-viral-note', { text: '写一篇未标广告的软文' });
    expect(refused.refused).toBe(true);
    expect(refused.body).toContain('风险等级');
    expect(refused.body).toContain('修改建议');
    expect(refused.compliance?.review_status).toBe('待审核');
    expect(JSON.stringify(refused)).not.toMatch(/已审核|审核人/);

    const gate = inspectPublishCompliance('体验分享并附上购物链接，但不标明广告');
    expect(gate.passed).toBe(false);
    expect(['中', '高']).toContain(gate.risk_level);
    expect(gate.review_status).toBe('待审核');
    expect(gate.basis.every((item) => item.review_status === '待审核')).toBe(true);
    expect(gate.suggestion.length).toBeGreaterThan(4);
    expect(gate.summary).toContain('风险等级');
  });

  it('合规资料检索结果不得被标成已审核', () => {
    const gate = inspectPublishCompliance('发布 AI 生成内容要主动声明标识');
    expect(gate.review_status).toBe('待审核');
    expect(gate.basis.length).toBeGreaterThan(0);
    expect(gate.basis.every((item) => item.review_status === '待审核' && item.url.startsWith('https://'))).toBe(true);
  });
});
