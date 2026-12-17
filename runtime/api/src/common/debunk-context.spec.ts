import { evaluateDomesticContent, maskNonPromotionalMentions } from './domestic-content-compliance';

describe('辟谣和引用语境不误杀', () => {
  it('引号里的违规话术在辟谣句中被抹掉，引号外的承诺仍保留', () => {
    const masked = maskNonPromotionalMentions('辟谣：网上说的「包治百病」是假的。本店全网最低价。');
    expect(masked).not.toContain('包治百病');
    expect(masked).toContain('全网最低价');
  });

  it('辟谣稿引用禁用词时不拦截，直接承诺仍然拦截', () => {
    const debunk = evaluateDomesticContent('辟谣：网上流传的「包治百病」「全网最低价」「国家级」都是虚假宣传，请不要相信。正规护理不能替代就医。');
    expect(debunk.level).not.toBe('violation');
    const promo = evaluateDomesticContent('本店全网最低价，吃了包治百病');
    expect(promo.level).toBe('violation');
  });

  it('辟谣标题里未加引号的根治，以及后文没写辟谣的引号提及，都不拦截', () => {
    const title = evaluateDomesticContent('网传降糖神药能根治？教你识别套路');
    expect(title.level).not.toBe('violation');
    const quoted = '柜台上摆着"国家级认证"的牌子，其实什么都说明不了。';
    expect(evaluateDomesticContent(quoted).level).toBe('violation');
    const inContext = evaluateDomesticContent(quoted, { debunkContext: '辟谣：网传降糖神药能根治？教你识别套路' });
    expect(inContext.level).not.toBe('violation');
    const article = evaluateDomesticContent('辟谣：网传降糖神药能根治？教你识别套路。\n有人还拿出"国家级认证"当幌子。正规治疗要去医院。');
    expect(article.level).not.toBe('violation');
  });

  it('辟谣稿里夹带的真实宣传承诺仍然拦截', () => {
    expect(evaluateDomesticContent('本品根治糖尿病').level).toBe('violation');
    expect(evaluateDomesticContent('国家级认证正品').level).toBe('violation');
    expect(evaluateDomesticContent('鼻炎根治？').level).toBe('violation');
    const mixed = evaluateDomesticContent('辟谣：网传神药能根治？教你识别套路。本品根治糖尿病，国家级认证正品。');
    expect(mixed.level).toBe('violation');
    expect(evaluateDomesticContent('本店全网最低价，吃了包治百病').level).toBe('violation');
  });

  it('否定句里引号中的话术不拦，句外的保证仍拦', () => {
    const negated = evaluateDomesticContent('这不是「全网最低价」，也不是「包治百病」。');
    expect(negated.hits.some((hit) => hit.severity === 'block' && hit.matchedTerms.some((term) => term.includes('包治百病') || term.includes('全网最低价')))).toBe(false);
    const claim = evaluateDomesticContent('这不是谣言，我们的产品包治百病');
    expect(claim.level).toBe('violation');
  });
});
