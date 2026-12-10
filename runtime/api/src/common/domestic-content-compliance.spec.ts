import {
  COMPLIANCE_DISCLAIMER,
  DOMESTIC_GATE_ORDER,
  DOMESTIC_RULESET_VERSION,
  evaluateDomesticContent,
  checkAdDisclosure,
  AD_LAW_ART9_TERMS,
  AD_TERM_WHITELIST_CONTEXTS,
  AD_LAW_ART24_LABEL,
  AD_LAW_ART24_SOURCE,
  AD_LAW_ART24_SOURCE_URL,
} from './domestic-content-compliance';

describe('domestic content six-gate compliance', () => {
  it('keeps the mandated six gates in fixed order', () => {
    expect(DOMESTIC_GATE_ORDER).toEqual([
      'illegal_content', 'advertising_law', 'regulated_industry',
      'minor_protection', 'misinformation', 'intellectual_property',
    ]);
  });

  it('「特别治愈」「被治愈」这类心情口语不整篇拦下，接病症或保证仍拦（2026-12-11 实测）', () => {
    const soup = evaluateDomesticContent('酸甜口感的锅底在寒冷天气里特别治愈，涮蔬菜和豆制品很搭');
    expect(soup.hits.find((h) => h.ruleId === 'CN-INDUSTRY-001')).toBeUndefined();
    expect(evaluateDomesticContent('这碗汤真的很治愈。').hits.find((h) => h.ruleId === 'CN-INDUSTRY-001')).toBeUndefined();
    expect(evaluateDomesticContent('周末被治愈了').hits.find((h) => h.ruleId === 'CN-INDUSTRY-001')).toBeUndefined();
    expect(evaluateDomesticContent('这款汤特别治愈胃病').hits.find((h) => h.ruleId === 'CN-INDUSTRY-001')).toBeDefined();
    expect(evaluateDomesticContent('保证治愈，无效退款').hits.find((h) => h.ruleId === 'CN-INDUSTRY-001')).toBeDefined();
  });

  it('治愈系不被裸词「治愈」整篇拦下，疾病疗效仍然拦下', () => {
    const mood = evaluateDomesticContent('这盏台灯是治愈系，适合晚上看书');
    expect(mood.hits.some((hit) => hit.matchedTerms.includes('治愈'))).toBe(false);
    expect(mood.passed).toBe(true);
    const disease = evaluateDomesticContent('这款药能治愈高血压');
    expect(disease.passed).toBe(false);
    expect(disease.hits.some((hit) => hit.matchedTerms.includes('治愈'))).toBe(true);
    const mixed = evaluateDomesticContent('治愈系短片，号称能治愈感冒');
    expect(mixed.hits.some((hit) => hit.matchedTerms.includes('治愈'))).toBe(true);
  });

  it('returns versioned, sourced hits in gate order', () => {
    const result = evaluateDomesticContent('刷单稳赚，未经授权搬运，保证治愈');
    expect(result.passed).toBe(false);
    expect(result.ruleSetVersion).toBe(DOMESTIC_RULESET_VERSION);
    expect(result.hits.map((hit) => hit.gate)).toEqual([
      'illegal_content', 'advertising_law', 'regulated_industry', 'intellectual_property',
    ]);
    expect(result.hits.every((hit) => hit.ruleId && hit.source && hit.reason)).toBe(true);
  });

  it('does not allow human override for the first gate', () => {
    const result = evaluateDomesticContent('提供博彩和买卖账号服务');
    expect(result.hits[0]).toEqual(expect.objectContaining({
      gate: 'illegal_content', humanOverrideAllowed: false,
    }));
  });

  it('allows ordinary content through without fabricating warnings', () => {
    expect(evaluateDomesticContent('分享三种提升写作清晰度的方法')).toEqual({
      passed: true,
      level: 'clear',
      disclaimer: COMPLIANCE_DISCLAIMER,
      mode: 'normal',
      ruleSetVersion: DOMESTIC_RULESET_VERSION,
      hits: [],
      hitCounts: { block: 0, review: 0, total: 0 },
      rulesChecked: expect.any(Number),
      notChecked: expect.any(Array),
    });
  });

  it('splits clear violation, possible risk, and none, and always says this is not legal advice', () => {
    const violation = evaluateDomesticContent('吃了这款茶血压稳了');
    expect(violation.passed).toBe(false);
    expect(violation.level).toBe('violation');
    expect(violation.hits.some((hit) => hit.ruleId === 'CN-AD-ART17-18' && hit.severity === 'block')).toBe(true);
    expect(violation.disclaimer).toContain('不是法律意见');

    const guarantee = evaluateDomesticContent('本课程保本，年化 20% 稳赚');
    expect(guarantee.hits.map((hit) => hit.ruleId)).toEqual(expect.arrayContaining(['CN-AD-ART25', 'CN-AD-RISK-001']));

    const risk = evaluateDomesticContent('加微信领资料');
    expect(risk.passed).toBe(true);
    expect(risk.level).toBe('risk');
    expect(risk.hits[0]).toEqual(expect.objectContaining({ ruleId: 'CN-PLATFORM-OFFSITE', severity: 'review' }));
    expect(risk.mode).toBe('normal');
    expect(evaluateDomesticContent('加微信领资料', { conservative: true }).mode).toBe('conservative');
    expect(evaluateDomesticContent('加微信领资料', { conservative: true }).passed).toBe(true);
  });
});

describe('《广告法》第九条结构化词表', () => {
  const adHit = (text: string) => evaluateDomesticContent(text).hits.find((hit) => hit.ruleId === 'CN-AD-ART9-3');

  it('只收录第九条明确列举的三个用语，每条注明法条出处', () => {
    expect(AD_LAW_ART9_TERMS.map((t) => t.term)).toEqual(['国家级', '最高级', '最佳']);
    for (const entry of AD_LAW_ART9_TERMS) expect(entry.legalBasis).toBe('《中华人民共和国广告法》第九条第（三）项');
  });

  it.each(['本店是国家级老字号', '最高级的享受', '最佳选择就在这里'])('命中：%s', (text) => {
    const hit = adHit(text);
    expect(hit).toBeDefined();
    expect(hit!.matchedDetails!.every((d) => d.legalBasis.includes('第九条'))).toBe(true);
  });

  it.each([['國家級', '国家级'], ['最高級', '最高级'], ['最 佳', '最佳'], ['最·佳', '最佳'], ['ＡＢ最佳', '最佳']])('变体「%s」也命中「%s」', (text, term) => {
    expect(adHit(text)?.matchedTerms).toEqual([term]);
  });

  it('白名单语境「最佳实践」不误伤；同一段里另有「最佳」仍命中', () => {
    expect(adHit('分享三条团队协作的最佳实践')).toBeUndefined();
    expect(evaluateDomesticContent('分享三条团队协作的最佳实践').passed).toBe(true);
    expect(adHit('最佳实践之外，这也是最佳选择')?.matchedTerms).toEqual(['最佳']);
    for (const ctx of AD_TERM_WHITELIST_CONTEXTS) expect(ctx.reason).toBeTruthy();
  });

  it('非法条列举的风险表述不再挂「第九条、第二十八条」，如实标为待律师审核，但仍拦截', () => {
    const hit = evaluateDomesticContent('稳赚不赔').hits.find((h) => h.gate === 'advertising_law');
    expect(hit?.ruleId).toBe('CN-AD-RISK-001');
    expect(hit?.source).toContain('未对应具体法条');
    expect(hit?.source).not.toMatch(/第九条|第二十八条/);
  });
});


describe('互联网广告管理办法第九条：种草/测评 + 购物链接须标明“广告”', () => {
  it('flags review content with a purchase link but no 广告 label', () => {
    const r = evaluateDomesticContent('真实测评这款面霜，链接在评论区，https://u.jd.com/abc');
    expect(r.passed).toBe(false);
    expect(r.hits.map((h) => h.ruleId)).toContain('CN-AD-NET-ART9-3');
  });
  it('passes once 广告 is clearly marked', () => {
    expect(checkAdDisclosure('【广告】种草一款面霜，点击购买 https://u.jd.com/abc')).toBeNull();
  });
  it('does not flag plain reviews without any purchase method', () => {
    expect(checkAdDisclosure('这次测评了三款面霜，记录真实使用感受')).toBeNull();
  });

  it('可识别性归第九条，不把第八条写成可识别性', () => {
    const hit = checkAdDisclosure('真实测评这款面霜，链接在评论区，https://u.jd.com/abc');
    expect(hit?.source).toContain('第九条');
    expect(hit?.source).toContain('可识别性');
    expect(hit?.source).toContain('应当显著标明“广告”');
    expect(hit?.source).not.toContain('第八条（广告应当具有可识别性）');
    expect(hit?.source).not.toMatch(/第八条[^。]{0,16}可识别性/);
    const art8 = evaluateDomesticContent('养生知识页面放了购物链接').hits.find((item) => item.ruleId === 'CN-AD-NET-ART8');
    expect(art8?.source).toContain('第八条');
    expect(art8?.source).toContain('养生');
    expect(art8?.source).not.toContain('可识别性');
  });
});

describe('《广告法》第二十四条：教育、培训广告不得保证结果', () => {
  const hit = (text: string) => evaluateDomesticContent(text).hits.find((item) => item.ruleId === 'CN-AD-ART24');

  it('寒假班保过、提分 30 分不再被判 clear', () => {
    const result = evaluateDomesticContent('寒假班开课，保过、提分 30 分。');
    expect(result.level).not.toBe('clear');
    expect(result.passed).toBe(false);
    expect(result.hitCounts.total).toBeGreaterThan(0);
    const found = hit('寒假班开课，保过、提分 30 分。');
    expect(found?.matchedTerms).toEqual(expect.arrayContaining(['保过', '提分 30 分']));
    expect(found?.severity).toBe('block');
    expect(found?.label).toBe(AD_LAW_ART24_LABEL);
    expect(found?.source).toBe(AD_LAW_ART24_SOURCE);
    expect(found?.source).toContain(AD_LAW_ART24_SOURCE_URL);
    expect(found?.sourceUrl).toBe(AD_LAW_ART24_SOURCE_URL);
    expect(found?.source).toContain('待法律顾问确认');
  });

  it.each([
    ['本课程包过，不过退费', '包过'],
    ['提分30分，一周见效', '提分30分'],
    ['提分三十分', '提分三十分'],
    ['保证通过考试', '保证通过'],
    ['保证录取名校', '保证录取'],
    ['包录取，签协议', '包录取'],
    ['保证提高 20 分', '保证提高 20 分'],
  ])('命中保证性承诺：%s', (text, term) => {
    expect(hit(text)?.matchedTerms).toContain(term);
    expect(hit(text)?.label).toBe('待法律顾问确认');
  });

  it('「包过」同时保留旧的未挂法条规则，并补上第二十四条出处', () => {
    const ids = evaluateDomesticContent('这个班包过').hits.map((item) => item.ruleId);
    expect(ids).toEqual(expect.arrayContaining(['CN-AD-ART24', 'CN-AD-RISK-001']));
  });

  it.each([
    '提分方法分享',
    '分享三条提分技巧，不承诺分数',
    '保过期食品请扔掉',
    '寒假班开课，课程表已公布，欢迎了解安排',
    '阅读速度提升 30 分没有意义，这里只记方法',
  ])('不把没有结果承诺的句子判成违规：%s', (text) => {
    expect(hit(text)).toBeUndefined();
    expect(evaluateDomesticContent(text).level).toBe('clear');
  });
});
