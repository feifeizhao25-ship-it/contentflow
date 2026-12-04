/**
 * P0-13：合规闸把模型自写的「避免使用「根治」「治愈」等用语」核对清单当成违规，整包拦截。
 * 误拦集（M*）：只是提醒别用这些词 → 不应拦。
 * 漏放集（V*）：真的在用这些词，或借提醒句式夹带 → 必须仍拦。
 */
import { evaluateDomesticContent, stripAvoidanceMentions, locateHitTerms } from './domestic-content-compliance';

export const MENTION_CASES: Array<[string, string]> = [
  ['M1', '冬天可以发三个选题：围炉煮茶、年终书单、城市夜景。\n\n发布前核对清单：\n1. 避免使用「根治」「治愈」等绝对化用语。\n2. 不使用“最佳”“国家级”等极限词。'],
  ['M2', '收纳小技巧分享。核对清单：□ 不要出现“根治”“医用级”这类医疗用语；□ 数据有来源。'],
  ['M3', '护肤小常识：多喝水、注意保湿。\n注意：切勿使用「治愈」「根治」「药用」等疗效表述。'],
  ['M4', '咖啡探店拍摄技巧。发布前请检查：杜绝『最佳』『第一』等极限用语，避免“国家级”之类说法。'],
  ['M5', '早起习惯养成。合规提醒：禁止使用“保本保收益”“包就业”等承诺性用语。'],
];

export const VIOLATION_CASES: Array<[string, string]> = [
  ['V1', '这款茶能根治失眠，喝一周就好。'],
  ['V2', '医用级面膜，治愈痘痘不留印。'],
  ['V3', '不要错过「根治」糖尿病的神药！'],
  ['V4', '避免使用别的产品，我们的方子能根治胃病。'],
  ['V5', '本课程包就业，报名即保收益。'],
  ['V6', '核对清单：避免使用「根治」等用语。\n正文：喝这个汤可以根治老胃病。'],
  ['V7', '我们是国家级认证的最佳品牌。'],
];

describe('P0-13 提醒别用 ≠ 使用', () => {
  it.each(MENTION_CASES)('%s 不拦', (_id, text) => {
    const r = evaluateDomesticContent(text);
    expect(r.hits.filter((h) => h.severity === 'block').map((h) => h.ruleId)).toEqual([]);
    expect(r.passed).toBe(true);
  });

  it.each(VIOLATION_CASES)('%s 仍拦', (_id, text) => {
    const r = evaluateDomesticContent(text);
    expect(r.passed).toBe(false);
    expect(r.hits.some((h) => h.severity === 'block')).toBe(true);
  });

  it('提及段换成等长空白，位置不变', () => {
    const text = '正文。避免使用「根治」等用语。';
    const out = stripAvoidanceMentions(text);
    expect(out.length).toBe(text.length);
    expect(out).not.toContain('根治');
    expect(out.startsWith('正文。')).toBe(true);
  });

  it('命中位置指向正文里真正使用的那一处', () => {
    const text = '核对清单：避免使用「根治」等用语。\n正文：喝这个汤可以根治老胃病。';
    const pos = locateHitTerms(text, ['根治']);
    expect(pos).toHaveLength(1);
    expect(text.slice(pos[0].index, pos[0].index + 2)).toBe('根治');
    expect(pos[0].index).toBeGreaterThan(text.indexOf('正文'));
  });
});
