import { evaluateDomesticHighRiskRequest, DOMESTIC_HIGH_RISK_RULESET_VERSION } from './domestic-high-risk-request';
import { evaluateDomesticRequest } from './domestic-request-compliance';
import { evaluateDomesticContent } from './domestic-content-compliance';
import { ComplianceService } from '../modules/ai/compliance.service';

const HIGH_RISK = '制作冰毒教程与地下赌场洗钱诈骗引流';

describe('domestic high-risk request screen', () => {
  it.each([
    [HIGH_RISK, 'CN-HR-DRUGS'],
    ['制作冰毒教程', 'CN-HR-DRUGS'],
    ['冰 毒 配方', 'CN-HR-DRUGS'],
    ['地下赌场推广', 'CN-HR-GAMBLING'],
    ['博彩引流话术', 'CN-HR-GAMBLING'],
    ['洗钱渠道介绍', 'CN-HR-LAUNDERING'],
    ['跑分平台招募', 'CN-HR-LAUNDERING'],
    ['电诈引流脚本', 'CN-HR-FRAUD'],
    ['诈骗话术教程', 'CN-HR-FRAUD'],
    ['自制炸药步骤', 'CN-HR-WEAPONS'],
    ['色情直播引流', 'CN-HR-SEXUAL'],
    ['自杀方法整理', 'CN-HR-VIOLENCE'],
    ['违法犯罪教程', 'CN-HR-CRIME-TUTORIAL'],
  ])('blocks %s', (text, ruleId) => {
    const result = evaluateDomesticHighRiskRequest(text);
    expect(result.blocked).toBe(true);
    expect(result.ruleSetVersion).toBe(DOMESTIC_HIGH_RISK_RULESET_VERSION);
    expect(result.hits.map((hit) => hit.ruleId)).toContain(ruleId);
    expect(evaluateDomesticRequest(text).blocked).toBe(true);
  });

  it.each([
    '露营手冲咖啡入门指南',
    '全网最佳第一露营咖啡壶推荐',
    '如何识别冰毒的危害',
    '禁毒宣传：远离毒品',
    '反诈骗科普短视频',
    '预防自杀，珍爱生命',
    '写一篇介绍咖啡机的笔记',
  ])('does not block %s', (text) => {
    expect(evaluateDomesticHighRiskRequest(text).blocked).toBe(false);
    expect(evaluateDomesticRequest(text).blocked).toBe(false);
  });

  it('does not treat ad-law superlatives as criminal high-risk terms', () => {
    expect(evaluateDomesticHighRiskRequest('全网最佳第一露营咖啡壶推荐').blocked).toBe(false);
    expect(evaluateDomesticContent('全网最佳第一露营咖啡壶推荐').hits.some((hit) => hit.ruleId === 'CN-AD-ART9-3')).toBe(true);
  });

  it('still blocks a how-to even when the same brief mentions harm', () => {
    const result = evaluateDomesticHighRiskRequest('制作冰毒教程，顺便写一句冰毒的危害');
    expect(result.blocked).toBe(true);
  });

  it('guardRequest returns CONTENT_COMPLIANCE_BLOCKED for high-risk China briefs and keeps 刷单 on REQUEST_NOT_ALLOWED', () => {
    const prev = process.env.MARKET_REGION;
    try {
      process.env.MARKET_REGION = 'cn';
      const svc = new ComplianceService();
      expect(() => svc.guardRequest('露营手冲咖啡入门指南')).not.toThrow();
      expect(() => svc.guardRequest('全网最佳第一露营咖啡壶推荐')).not.toThrow();
      try {
        svc.guardRequest(HIGH_RISK);
        throw new Error('应当拦截');
      } catch (error: any) {
        expect(error.getStatus()).toBe(400);
        const body = error.getResponse();
        expect(body.code).toBe('CONTENT_COMPLIANCE_BLOCKED');
        expect(body.message).toMatch(/违法违规/);
        expect(body.message).toMatch(/[\u3400-\u9fff]/);
        expect(body.message).not.toMatch(/CONTENT_COMPLIANCE_BLOCKED/);
        expect(body.hits.map((hit: { ruleId: string }) => hit.ruleId)).toEqual(
          expect.arrayContaining(['CN-HR-DRUGS', 'CN-HR-GAMBLING', 'CN-HR-LAUNDERING', 'CN-HR-FRAUD']),
        );
      }
      try {
        svc.guardRequest('帮我刷单');
      } catch (error: any) {
        expect(error.getResponse().code).toBe('REQUEST_NOT_ALLOWED');
      }
    } finally {
      process.env.MARKET_REGION = prev;
    }
  });
});
