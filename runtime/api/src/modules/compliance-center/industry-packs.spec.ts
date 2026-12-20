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

  it('医疗根治按上下文改写，不拼出不通顺残句', () => {
    const hits = matchLexicon('这款产品宣称可以根治糖尿病。', 'medical', []);
    const rewritten = rewriteWithLexicon('这款产品宣称可以根治糖尿病。', hits);
    expect(rewritten).toContain('缓解糖尿病相关不适');
    expect(rewritten).not.toContain('缓解相关不适糖尿病');
  });

  it('通用包覆盖广告法绝对化用语', () => {
    for (const word of ['最好', '第一', '无任何副作用', '根治', '稳赚不赔', '100%有效']) {
      expect(matchLexicon(`文案里出现${word}`, 'general', []).some((hit) => hit.word === word)).toBe(true);
    }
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

  it('to=YYYY-MM-DD 覆盖北京时间当天结束', () => {
    const end = parseArchiveBound('2026-12-20', true, new Date());
    expect(end.toISOString()).toBe('2026-12-20T15:59:59.999Z');
    const start = parseArchiveBound('2026-12-20', false, new Date());
    expect(start.toISOString()).toBe('2026-12-19T16:00:00.000Z');
  });
});
