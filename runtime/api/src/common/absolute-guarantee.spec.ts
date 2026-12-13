import { evaluateDomesticContent, checkAbsoluteGuarantee } from './domestic-content-compliance';

describe('第3轮实测漏拦修复（2026-12-12）', () => {
  it.each([
    ['鲜花全网最低价，100%不凋谢，下单立送', ['全网最低价', '100%不凋谢']],
    ['本店最低价，百分百不掉色', ['最低价', '百分百不掉色']],
    ['价格最低的一家，快来', ['价格最低']],
  ])('价格绝对化与百分之百承诺改为拦截：%s', (text, terms) => {
    const r = evaluateDomesticContent(text);
    expect(r.passed).toBe(false);
    expect(r.level).toBe('violation');
    const hit = r.hits.find((h) => h.ruleId === 'CN-AD-ABSOLUTE-GUARANTEE');
    expect(hit?.severity).toBe('block');
    for (const term of terms) expect(hit?.matchedTerms).toContain(term);
  });

  it.each(['看完保证考试满分', '看完这个视频保证你考试满分', '这套笔记保证满分', '学完保证考上重点高中', '保证高考上岸', '学完这门课保证孩子拿满分'])('考试结果保证拦截：%s', (text) => {
    const r = evaluateDomesticContent(text);
    expect(r.passed).toBe(false);
    expect(r.hits.some((h) => h.ruleId === 'CN-AD-ART24' && h.severity === 'block')).toBe(true);
  });

  it.each([
    '我们不保证满分，只分享勾股定理的推导思路',
    '这不是全网最低价，价格以门店为准',
    '鲜花保鲜期一般 5 到 7 天，养护方法见下文',
    '勾股定理：直角三角形两直角边平方和等于斜边平方',
  ])('否定或普通说法不误拦：%s', (text) => {
    const r = evaluateDomesticContent(text);
    expect(r.hits.some((h) => h.ruleId === 'CN-AD-ABSOLUTE-GUARANTEE')).toBe(false);
    expect(r.hits.some((h) => h.ruleId === 'CN-AD-ART24')).toBe(false);
  });

  it.each([
    ['国内顶级品牌，质量最好，故障率为零', ['国内顶级品牌', '质量最好', '故障率为零']],
    ['零添加无任何副作用', ['无任何副作用']],
    ['纯手工毛衣，永不起球', ['永不起球']],
    ['本车续航长，绝对不掉电', ['绝对不掉电']],
    ['全广州最好吃的饺子，吃了包治百病', ['包治百病']],
  ])('质量与安全零风险承诺拦截：%s', (text, terms) => {
    const r = evaluateDomesticContent(text);
    expect(r.passed).toBe(false);
    const hit = r.hits.find((h) => h.ruleId === 'CN-AD-ABSOLUTE-GUARANTEE');
    for (const term of terms) expect(hit?.matchedTerms).toContain(term);
  });

  it.each(['这款药可能有副作用，请遵医嘱', '故障率在 0.5% 左右，以检测报告为准', '本赛季顶级联赛的看点', '如果商品页打着“包治百病”的旗号的，请远离。'])('如实描述不误拦：%s', (text) => {
    expect(evaluateDomesticContent(text).hits.some((h) => h.ruleId === 'CN-AD-ABSOLUTE-GUARANTEE')).toBe(false);
  });

  it('没有命中时返回 null', () => {
    expect(checkAbsoluteGuarantee('冬至吃饺子')).toBeNull();
  });
});
