import { tokenize } from './bm25';
import { segmentChinese } from './zh-segment';

describe('中文分词', () => {
  it('领域词整词切出，并保留二元组', () => {
    const tokens = segmentChinese('小红书爆款图文要做差异化改写');
    expect(tokens).toEqual(expect.arrayContaining(['小红书', '爆款图文', '差异化改写']));
    expect(tokenize('广告标识', 'cn')).toContain('广告');
  });

  it('英文词仍按小写切分', () => {
    expect(tokenize('AI label rules', 'en')).toEqual(expect.arrayContaining(['ai', 'label', 'rules']));
  });
});
