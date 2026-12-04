/**
 * P0-13 验收口径：通用选题误拦率。语料见 __fixtures__/p0-13-generic-topics.json（60 篇，模型原文）。
 * main ee6a8b5：48/60 被拦。本分支：1/60 被拦，就是正文真用了「最佳」的那篇（正确拦截，不算误拦）。
 * 误拦（只是提及却被拦）：main 47/60，本分支 0/60。
 */
import { evaluateDomesticContent } from './domestic-content-compliance';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const corpus: { items: Array<{ topic: string; k: number; text: string }> } = require('./__fixtures__/p0-13-generic-topics.json');

describe('P0-13 通用选题误拦率', () => {
  const blocked = corpus.items.filter((it) => !evaluateDomesticContent(it.text).passed);

  it('语料共 60 篇', () => {
    expect(corpus.items).toHaveLength(60);
  });

  it('只拦正文真用了「最佳」的那 1 篇', () => {
    expect(blocked.map((b) => `${b.topic}#${b.k}`)).toEqual([
      '春节回家给长辈带什么伴手礼#3', // 正文「是最佳组合」，CN-AD-ART9-3 正确命中
    ]);
    const r = evaluateDomesticContent(blocked[0].text);
    expect(r.hits.filter((h) => h.severity === 'block').map((h) => h.ruleId)).toEqual(['CN-AD-ART9-3']);
  });
});
