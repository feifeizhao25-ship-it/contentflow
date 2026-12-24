import { diffText, matchLexicon, parseArchiveBound, rewriteWithLexicon } from './industry-packs';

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
