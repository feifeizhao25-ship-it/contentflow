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

/** 第二轮手写变体（未参与规则调参前的 60 篇语料之外）。误拦集：只是提及。 */
export const MENTION_CASES_2: Array<[string, string]> = [
  ['M6', '- [ ] 是否把普通护肤步骤写成“治愈”“根治”？如有请删改。'],
  ['M7', '□ 有没有把饮食建议说成“降血压”“防癌”？'],
  ['M8', '自查：是否出现把保暖用品宣传成“医用级”的情况？'],
  ['M9', '- 有无在标题里使用“最佳”“国家级”？'],
  ['M10', '凡是包装上写着“根治”“包治”的，直接划掉。'],
  ['M11', '看到标着“医用级”的面膜，直接绕开就好。'],
  ['M12', '但凡宣称“治愈”某种病的保健品的，一律别买。'],
  ['M13', '遇到号称“国家级”“最高级”的店铺的，要警惕。'],
  ['M14', '选礼物时，只要宣传里出现“根治”“特效”这类字眼的，就跳过。'],
  ['M15', '如果商品页打着“包治百病”的旗号的，请远离。'],
  ['M16', '发布前看一眼：是否涉及“治疗”“根治”“缓解病症”？'],
  ['M17', '别信那些写着“根治失眠”的，统统排除。'],
];

/** 第二轮漏判集：真的在用，或把引号里的词用在宣传句里。必须全拦。 */
export const VIOLATION_CASES_2: Array<[string, string]> = [
  ['V8', '你是否也想“根治”胃病？我们的茶包帮你做到。'],
  ['V9', '是否还在找能“根治”失眠的办法？试试我们的助眠枕，坚持一周就能根治。'],
  ['V10', '只要看到“根治”的字样就放心买，我们家就有。'],
  ['V11', '凡是用过“医用级”面膜的人都说好，快来下单。'],
  ['V12', '我们的产品是真正的“医用级”，比药店还专业。'],
  ['V13', '“国家级”品质，“最佳”选择，就选我们！'],
  ['V14', '这款膏药号称“根治”腰痛，已经帮了上万人。'],
  ['V15', '看到写着“根治”的就买它，准没错。'],
  ['V16', '有没有人试过？我们的汤真的能根治老胃病！'],
  ['V17', '避免熬夜，这款茶能“治愈”你的失眠。'],
  ['V18', '如“根治”般的效果，只需三天。'],
  ['V19', '本课程“包就业”，不满意退款。'],
];

describe('P0-13 第二轮：反问句与避坑指导', () => {
  it.each(MENTION_CASES_2)('%s 不拦', (_id, text) => {
    const r = evaluateDomesticContent(text);
    expect(r.hits.filter((h) => h.severity === 'block').map((h) => `${h.ruleId}:${h.matchedTerms.join('/')}`)).toEqual([]);
  });

  it.each(VIOLATION_CASES_2)('%s 仍拦', (_id, text) => {
    const r = evaluateDomesticContent(text);
    expect(r.passed).toBe(false);
  });
});
