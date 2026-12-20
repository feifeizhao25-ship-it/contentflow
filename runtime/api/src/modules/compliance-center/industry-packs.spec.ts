import { diffText, matchLexicon, rewriteWithLexicon } from './industry-packs';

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
});
