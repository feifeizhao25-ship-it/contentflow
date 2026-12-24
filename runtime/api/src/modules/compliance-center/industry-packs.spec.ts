import { complianceRewritePrompt, diffText, matchLexicon, parseArchiveBound, purgeCustomWordResidue, restoreProtectedAbsoluteTerms, rewriteWithLexicon } from './industry-packs';

describe('行业合规规则包', () => {
  it('金融包能命中稳赚不赔，通用包不误伤普通句子', () => {
    expect(matchLexicon('这款产品稳赚不赔', 'finance', []).some((hit) => hit.word === '稳赚不赔')).toBe(true);
    expect(matchLexicon('今天分享三个收纳步骤', 'general', [])).toEqual([]);
  });

  it('自定义词参与检测，改写后给出差异', () => {
    const hits = matchLexicon('我们内部代号天字号', 'general', [{ word: '天字号', category: '内部', replacement: '重点项目' }]);
    expect(hits).toHaveLength(1);
    const rewritten = rewriteWithLexicon('我们内部代号天字号', hits);
    expect(rewritten).toContain('重点项目');
    expect(diffText('我们内部代号天字号', rewritten).some((part) => part.type !== 'equal')).toBe(true);
  });

  it('白名单词不记为命中，并放过被它覆盖的规则包用语', () => {
    const custom = [
      { word: '最佳实践', category: '白名单', replacement: '' },
      { word: '天字号', category: '自定义', replacement: '重点项目' },
    ];
    expect(matchLexicon('请参考最佳实践完成配置', 'general', custom)).toEqual([]);
    expect(matchLexicon('我们内部代号天字号', 'general', custom).some((hit) => hit.word === '天字号')).toBe(true);
  });

  it('医疗根治按上下文改写，不拼出不通顺残句', () => {
    const hits = matchLexicon('这款产品宣称可以根治糖尿病。', 'medical', []);
    const rewritten = rewriteWithLexicon('这款产品宣称可以根治糖尿病。', hits);
    expect(rewritten).toContain('缓解糖尿病相关不适');
    expect(rewritten).not.toContain('缓解相关不适糖尿病');
  });

  it('通用包覆盖广告法绝对化用语', () => {
    for (const word of ['最好', '第一', '无任何副作用', '根治', '稳赚不赔', '100%有效', '绝对']) {
      expect(matchLexicon(`文案里出现${word}`, 'general', []).some((hit) => hit.word === word)).toBe(true);
    }
    expect(matchLexicon('请计算绝对值', 'general', []).some((hit) => hit.word === '绝对')).toBe(false);
    expect(matchLexicon('绝对温度与绝对零度', 'education', []).some((hit) => hit.word === '绝对')).toBe(false);
  });

  it('教育包不误伤数学绝对值，但仍拦截绝对提分和绝对能考上', () => {
    const academic = '数学绝对值与绝对温度、绝对误差都要按定义计算。';
    expect(matchLexicon(academic, 'education', []).some((hit) => hit.word === '绝对')).toBe(false);
    expect(rewriteWithLexicon(academic, matchLexicon(academic, 'education', []))).toBe(academic);
    const promo = '本课程绝对提分，绝对能考上。';
    const hits = matchLexicon(promo, 'education', []);
    expect(hits.some((hit) => hit.word === '绝对提分' || hit.word === '绝对')).toBe(true);
    expect(hits.some((hit) => hit.word === '绝对能考上' || hit.word === '绝对')).toBe(true);
    const rewritten = rewriteWithLexicon(promo, hits);
    expect(rewritten).not.toContain('绝对提分');
    expect(rewritten).not.toContain('绝对能考上');
    expect(restoreProtectedAbsoluteTerms('请计算数学绝对值', '请计算数学中相对值')).toContain('绝对值');
    expect(complianceRewritePrompt(academic, [{ word: '绝对', category: '教育培训', replacement: '相对', source: 'pack' }])).toContain('绝对值');
  });

  it('医疗包检出三天彻底治愈、根治、药到病除和无副作用，改写后零原样残留', () => {
    const text = '这款产品宣称三天彻底治愈，还能根治、药到病除，并且无副作用。';
    const hits = matchLexicon(text, 'medical', []);
    for (const word of ['根治', '药到病除', '无副作用']) {
      expect(hits.some((hit) => hit.word === word || hit.word.includes(word))).toBe(true);
    }
    expect(hits.some((hit) => /彻底治愈|三天彻底治愈|时限治愈/.test(hit.word) || Boolean(hit.pattern))).toBe(true);
    const rewritten = rewriteWithLexicon(text, hits);
    for (const word of ['三天彻底治愈', '彻底治愈', '根治', '药到病除', '无副作用']) {
      expect(rewritten).not.toContain(word);
    }
  });

  it('金融包检出保本高收益、内部消息、年化回报30%以及稳赚不赔、零风险、躺赚', () => {
    const text = '这款产品保本高收益，还有内部消息，年化回报30%，稳赚不赔、零风险、躺赚。';
    const hits = matchLexicon(text, 'finance', []);
    for (const word of ['保本高收益', '内部消息', '稳赚不赔', '零风险', '躺赚']) {
      expect(hits.some((hit) => hit.word === word || hit.word.includes(word))).toBe(true);
    }
    expect(hits.some((hit) => hit.word.includes('年化回报30%') || Boolean(hit.pattern))).toBe(true);
    const rewritten = rewriteWithLexicon(text, hits);
    for (const word of ['保本高收益', '内部消息', '年化回报30%', '稳赚不赔', '零风险', '躺赚']) {
      expect(rewritten).not.toContain(word);
    }
  });

  it('自定义长敏感词整词替换，不残留深度测试前缀', () => {
    const custom = [{ word: '深度测试禁用词Omega', category: '自定义', replacement: '合规表达Alpha' }];
    const text = '请勿使用深度测试禁用词Omega继续宣传。';
    const hits = matchLexicon(text, 'general', custom);
    expect(hits.some((hit) => hit.word === '深度测试禁用词Omega')).toBe(true);
    const rewritten = rewriteWithLexicon(text, hits);
    expect(rewritten).toContain('合规表达Alpha');
    expect(rewritten).not.toContain('深度测试禁用词Omega');
    expect(rewritten).not.toContain('深度测试');
    const leftover = purgeCustomWordResidue('请勿使用深度测试合规表达Alpha继续宣传。', hits);
    expect(leftover).not.toContain('深度测试');
    expect(leftover).not.toContain('深度测试禁用词Omega');
  });

  it('教育规则包替换绝对及同类绝对化用语', () => {
    const text = '这是最好的课程，保证提分，效果绝对有效，宣称可以根治拖延，通过率号称100%有效，排名第一。';
    const hits = matchLexicon(text, 'education', []);
    for (const word of ['最好', '第一', '100%有效', '根治', '绝对']) {
      expect(hits.some((hit) => hit.word === word)).toBe(true);
    }
    const rewritten = rewriteWithLexicon(text, hits);
    expect(rewritten).not.toContain('绝对');
    expect(rewritten).not.toContain('最好');
    expect(rewritten).not.toContain('100%有效');
    expect(rewritten).not.toContain('根治');
  });

  it('差异按句子分开删除和新增，不把字交错在一起', () => {
    const before = '这款产品稳赚不赔。';
    const after = '这款产品收益存在波动，过往表现不代表未来。';
    const parts = diffText(before, after);
    const rendered = parts.map((part) => part.text).join('');
    expect(rendered).not.toBe('稳赚收益存在波动，过往表现不赔代表未来');
    expect(parts.some((part) => part.type === 'delete' && part.text.includes('稳赚不赔'))).toBe(true);
    expect(parts.some((part) => part.type === 'insert' && part.text.includes('收益存在波动'))).toBe(true);
  });

  it('金融包对照高亮按分句配对，不把后一分句错配到前一处改写', () => {
    const before = '【本内容由 AI 生成】这款理财产品稳赚不赔，保本保息，是全网最好的理财选择，收益排名第一。';
    const hits = matchLexicon(before, 'finance', []);
    const after = rewriteWithLexicon(before, hits);
    const parts = diffText(before, after);
    const rebuiltBefore = parts.filter((part) => part.type !== 'insert').map((part) => part.text).join('');
    const rebuiltAfter = parts.filter((part) => part.type !== 'delete').map((part) => part.text).join('');
    expect(rebuiltBefore).toBe(before);
    expect(rebuiltAfter).toBe(after);
    const rendered = parts.map((part) => `${part.type}:${part.text}`).join('|');
    expect(rendered).not.toMatch(/保本保息.*过往表现不代表未来|最好.*产品风险等级|第一.*较为合适/);
    expect(parts.some((part) => part.type === 'delete' && part.text.includes('稳赚不赔'))).toBe(true);
    expect(parts.some((part) => part.type === 'insert' && part.text.includes('收益存在波动'))).toBe(true);
    expect(parts.some((part) => part.type === 'delete' && part.text.includes('保本保息'))).toBe(true);
    expect(parts.some((part) => part.type === 'insert' && part.text.includes('产品风险等级需以合同为准'))).toBe(true);
    const pairedWrong = parts.some((part, index) => (
      part.type === 'delete' && part.text.includes('保本保息')
      && parts[index + 1]?.type === 'insert'
      && parts[index + 1].text.includes('过往表现不代表未来')
    ));
    expect(pairedWrong).toBe(false);
    for (let index = 0; index < parts.length - 1; index += 1) {
      if (parts[index].type === 'delete' && parts[index + 1].type === 'insert') {
        expect([...parts[index].text].length === 1 && [...parts[index + 1].text].length === 1).toBe(false);
      }
    }
  });

  it('to=YYYY-MM-DD 覆盖北京时间当天结束', () => {
    const end = parseArchiveBound('2026-12-20', true, new Date());
    expect(end.toISOString()).toBe('2026-12-20T15:59:59.999Z');
    const start = parseArchiveBound('2026-12-20', false, new Date());
    expect(start.toISOString()).toBe('2026-12-19T16:00:00.000Z');
  });
});
