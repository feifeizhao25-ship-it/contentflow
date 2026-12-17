import { isTitlePackagingLine, parseGeneratedTitles, resolveRequestedTitleCount, titleLimitFor } from './title-parser';

describe('parseGeneratedTitles', () => {
  it('strips explanatory prefix lines like "以下是……"', () => {
    const raw = [
      '以下是为您生成的5个吸引人的标题：',
      '1. 标题A',
      '2. 标题B',
      '3. 标题C',
    ].join('\n');

    const titles = parseGeneratedTitles(raw, 5);
    expect(titles).toEqual(['标题A', '标题B', '标题C']);
    expect(titles.some((t) => t.includes('以下是'))).toBe(false);
  });

  it('drops trailing courtesy lines like "希望对你有帮助"', () => {
    const raw = ['标题A', '标题B', '希望这些标题对您有帮助！', '如需调整请告诉我'].join('\n');
    expect(parseGeneratedTitles(raw, 5)).toEqual(['标题A', '标题B']);
  });

  it('removes list markers, markdown emphasis and wrapping quotes', () => {
    const raw = [
      '- **「标题A」**',
      '1、 《标题B》 ',
      '2) "标题C"',
      '标题3：标题D',
    ].join('\n');
    expect(parseGeneratedTitles(raw, 10)).toEqual(['标题A', '标题B', '标题C', '标题D']);
  });

  it('skips separator lines, header-only lines and overlong lines', () => {
    const raw = [
      '---',
      '标题：',
      '短标题',
      '这是一个远远超过五十个字符上限因此绝不可能是合格标题的说明性长句子它不应该被当作标题返回给用户',
    ].join('\n');
    expect(parseGeneratedTitles(raw, 10)).toEqual(['短标题']);
  });

  it('deduplicates and respects the requested count', () => {
    const raw = ['标题A', '标题A', '标题B', '标题C'].join('\n');
    expect(parseGeneratedTitles(raw, 2)).toEqual(['标题A', '标题B']);
  });

  it('fails closed when no valid title can be parsed', () => {
    const raw = ['以下是为您生成的标题：', '希望对您有帮助！'].join('\n');
    expect(() => parseGeneratedTitles(raw, 5)).toThrow(/未通过结构化校验/);
    expect(() => parseGeneratedTitles('', 5)).toThrow(/未通过结构化校验/);
  });

  it('strips markdown heading markers and numbering ("### 1. 标题") returned by the model', () => {
    const raw = ['### 1. 2026年必吃！火锅店独家揭秘', '## 2. 火锅控必看', '#### 3、第三个标题', '**4. 加粗序号标题**', '5. 2026年榜单'].join('\n');
    expect(parseGeneratedTitles(raw, 10)).toEqual(['2026年必吃！火锅店独家揭秘', '火锅控必看', '第三个标题', '加粗序号标题', '2026年榜单']);
  });

  it('补回被剥掉的前引号，不把成对引号拆成落单的后引号', () => {
    expect(parseGeneratedTitles('1. 国家级认证”保健品别急着信', 1)).toEqual(['“国家级认证”保健品别急着信']);
    expect(parseGeneratedTitles('1. “国家级认证”保健品别急着信', 1)).toEqual(['“国家级认证”保健品别急着信']);
    expect(parseGeneratedTitles('1. 「只有前引号', 1)).toEqual(['只有前引号']);
  });

  it('keeps titles that merely start with digits or a year', () => {
    expect(parseGeneratedTitles('2026年新品清单\n10个技巧', 5)).toEqual(['2026年新品清单', '10个技巧']);
  });

  it('小红书丢掉超过 20 字的新标题，其他平台仍保留 50 字以内的标题', () => {
    const long = '一二三四五六七八九十'.repeat(2) + '额外';
    expect(titleLimitFor('xhs')).toBe(20);
    expect(titleLimitFor('douyin')).toBe(50);
    expect([...long].length).toBeGreaterThan(20);
    expect(long.length).toBeLessThanOrEqual(50);
    expect(parseGeneratedTitles(`${long}\n短标题`, 5, 'xhs')).toEqual(['短标题']);
    expect(parseGeneratedTitles(`${long}\n短标题`, 5, 'douyin')).toEqual([long, '短标题']);
    expect(parseGeneratedTitles(`${long}\n短标题`, 5)).toEqual([long, '短标题']);
  });

  it('丢掉带「爆款」或「最火」的标题，其余标题保留', () => {
    expect(parseGeneratedTitles('冬至包饺子必看爆款馅\n短标题\n2026最火写法', 5, 'douyin')).toEqual(['短标题']);
  });

  it('drops packaging lines like "6个小红书爆款标题" and still keeps real titles', () => {
    const raw = [
      '6个小红书爆款标题',
      '1. 鼻炎根治？',
      '2. 秋季护理笔记',
      '3. 温差大怎么护肤',
      '4. 出门记得围巾',
      '5. 睡前热牛奶',
      '6. 多喝水',
    ].join('\n');
    expect(parseGeneratedTitles(raw, 5)).toEqual(['鼻炎根治？', '秋季护理笔记', '温差大怎么护肤', '出门记得围巾', '睡前热牛奶']);
    expect(parseGeneratedTitles(raw, 5).some((title) => title.includes('爆款标题'))).toBe(false);
    expect(isTitlePackagingLine('10个技巧')).toBe(false);
  });
});

describe('resolveRequestedTitleCount', () => {
  it('uses the N written in the topic, including platform words between 个 and 标题', () => {
    expect(resolveRequestedTitleCount('请给我5个标题', 6)).toBe(5);
    expect(resolveRequestedTitleCount('写 5 个小红书标题', 6)).toBe(5);
    expect(resolveRequestedTitleCount('五个标题', 6)).toBe(5);
    expect(resolveRequestedTitleCount('5个小红书爆款标题', 6)).toBe(5);
  });

  it('keeps the caller count when the topic does not ask for a title count, or the number is outside 1-10', () => {
    expect(resolveRequestedTitleCount('秋天的读书笔记', 6)).toBe(6);
    expect(resolveRequestedTitleCount('10个技巧', 6)).toBe(6);
    expect(resolveRequestedTitleCount('请给15个标题', 6)).toBe(6);
    expect(resolveRequestedTitleCount('0个标题', 6)).toBe(6);
  });
});
