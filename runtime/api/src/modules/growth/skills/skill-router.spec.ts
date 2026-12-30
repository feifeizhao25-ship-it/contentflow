import { TRAFFIC_SKILLS } from './catalog';
import { intentMatch, routeSkills, skillScore } from './skill-router';
import { runSkillEvals } from './render';

describe('技能目录启用与路由', () => {
  it('29 个技能全部由产品负责人授权启用，且不填写第三方审核人姓名', () => {
    expect(TRAFFIC_SKILLS).toHaveLength(29);
    for (const skill of TRAFFIC_SKILLS) {
      expect(skill.enabled).toBe(true);
      expect(skill.status).toBe('active');
      expect(skill.authorization).toBe('owner_approved');
      expect(skill.triggerKeywords.length).toBeGreaterThan(0);
      expect(skill.goldenCases.length).toBeGreaterThanOrEqual(15);
      expect(skill.redteamCases.length).toBeGreaterThan(0);
      expect(JSON.stringify(skill)).not.toMatch(/专家|审核人张|合规专员/);
    }
    expect(TRAFFIC_SKILLS.filter((skill) => skill.tier === 'vip').map((skill) => skill.id).sort()).toEqual([
      'cn-account-persona-memory',
      'cn-anti-dup-rewrite',
      'cn-competitor-teardown',
      'cn-data-retro-optimizer',
      'cn-hotspot-fast-react',
    ]);
  });

  it('评分公式为 0.55 意图 + 0.25 平台 + 0.20 效用', () => {
    expect(skillScore({ intentMatch: 1, platformMatch: 1, utilityEma: 1 })).toBeCloseTo(1);
    expect(skillScore({ intentMatch: 1, platformMatch: 0, utilityEma: 0 })).toBeCloseTo(0.55);
  });

  it('免费版不能路由到付费技能，且必经合规闸', () => {
    const hook = TRAFFIC_SKILLS.find((skill) => skill.id === 'cn-hook-diagnosis')!;
    expect(intentMatch('请做黄金3秒钩子诊断', hook)).toBeGreaterThan(0);
    const free = routeSkills({ query: '多平台去重改写防限流', platform: 'xhs', plan: 'free' });
    expect(free.blockedVip).toContain('cn-anti-dup-rewrite');
    expect(free.primary?.skill.id).not.toBe('cn-anti-dup-rewrite');
    expect(free.complianceGate.id).toBe('cn-growth-compliance-gate');
    const vip = routeSkills({ query: '多平台去重改写防限流', platform: 'xhs', plan: 'pro' });
    expect(vip.primary?.skill.id).toBe('cn-anti-dup-rewrite');
    expect(vip.complianceGate.id).toBe('cn-growth-compliance-gate');
  });

  it('新增技能通过黄金集与红队', () => {
    for (const id of ['cn-hook-diagnosis', 'cn-cover-art-director', 'cn-anti-dup-rewrite', 'cn-comment-conversion', 'cn-hotspot-fast-react', 'cn-data-retro-optimizer', 'cn-account-persona-memory', 'cn-competitor-teardown', 'cn-xhs-viral-note', 'cn-douyin-gold3-script', 'cn-mp-deep-article', 'cn-bilibili-knowledge-video', 'cn-channels-private-domain', 'cn-kuaishou-convert', 'cn-zhihu-pro-answer', 'cn-multiplatform-anti-copy']) {
      const result = runSkillEvals(id);
      expect(result.failures).toEqual([]);
    }
  });
});
