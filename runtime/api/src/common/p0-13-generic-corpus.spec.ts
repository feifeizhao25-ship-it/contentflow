/**
 * P0-13 验收口径：通用选题误拦率。语料见 __fixtures__/p0-13-generic-topics.json（60 篇，模型原文）。
 * main ee6a8b5：48/60 被拦（80%）。本分支：3/60（5%），剩余 3 篇逐条列在下面。
 */
import { evaluateDomesticContent } from './domestic-content-compliance';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const corpus: { items: Array<{ topic: string; k: number; text: string }> } = require('./__fixtures__/p0-13-generic-topics.json');

describe('P0-13 通用选题误拦率', () => {
  const blocked = corpus.items.filter((it) => !evaluateDomesticContent(it.text).passed);

  it('语料共 60 篇', () => {
    expect(corpus.items).toHaveLength(60);
  });

  it('被拦不超过 3 篇（5%），且就是已知的 3 篇', () => {
    expect(blocked.map((b) => `${b.topic}#${b.k}`).sort()).toEqual([
      '宠物猫冬季护理小贴士#2', // 「或把护理建议包装成“治疗”“根治”？」问句里的提及，未识别
      '春节回家给长辈带什么伴手礼#0', // 「凡是宣传里出现"包治""根治"…的，直接划掉」，未识别
      '春节回家给长辈带什么伴手礼#3', // 正文真用了「是最佳组合」，规则本身命中，未放宽
    ]);
  });
});
