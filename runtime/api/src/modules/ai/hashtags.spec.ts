import { extractStructuredHashtags, keywordHashtags, sanitizeHashtags } from './hashtags';

describe('话题标签去掉半句话残片', () => {
  const previous = process.env.MARKET_REGION;
  beforeEach(() => { delete process.env.MARKET_REGION; });
  afterEach(() => { if (previous === undefined) delete process.env.MARKET_REGION; else process.env.MARKET_REGION = previous; });

  it('提取时丢掉「很容易」「不知不觉中变」这类截断短语', () => {
    const tags = keywordHashtags('肩颈很容易不知不觉中变僵。办公室肩颈放松。', 8);
    expect(tags.join(' ')).not.toMatch(/肩颈很容易|不知不觉中变|很容易|不知不觉/);
    expect(sanitizeHashtags(['#肩颈很容易', '#不知不觉中变', '#肩颈放松', '#成都打工人'])).toEqual(['#肩颈放松', '#成都打工人']);
  });

  it('结构化话题行同样丢掉半句碎片，完整标签保留', () => {
    const tags = extractStructuredHashtags('【话题标签】#肩颈很容易 #不知不觉中变 #肩颈放松 #办公室');
    expect(tags).toEqual(['#肩颈放松', '#办公室']);
  });

  it('拒绝口语半句残片，保留 2 到 8 字名词短语', () => {
    expect(sanitizeHashtags(['#手脚总是凉', '#想喝点热', '#肩颈很容易', '#不知不觉中变', '#冬季养生', '#手脚冰凉调理']))
      .toEqual(['#冬季养生', '#手脚冰凉调理']);
    const extracted = extractStructuredHashtags('【话题标签】#手脚总是凉 #想喝点热 #肩颈很容易 #不知不觉中变 #冬季养生');
    expect(extracted).toEqual(['#冬季养生']);
    expect(extracted.join('')).not.toMatch(/手脚总是凉|想喝点热|肩颈很容易|不知不觉中变/);
  });

  it('拒绝口语半句话题，保留 2 到 8 字名词短语', () => {
    const rejected = ['#又不想太麻烦', '#下午三四点那种', '#脖子不是自己', '#手脚总是凉', '#想喝点热', '#肩颈很容易', '#不知不觉中变'];
    expect(sanitizeHashtags(rejected)).toEqual([]);
    expect(sanitizeHashtags(['#冬季养生', '#护颈指南', '#职场健康'])).toEqual(['#冬季养生', '#护颈指南', '#职场健康']);
    expect(sanitizeHashtags(['#又不想太麻烦', '#冬季养生', '#下午三四点那种', '#护颈指南'])).toEqual(['#冬季养生', '#护颈指南']);
  });

  it('正文含「与其点外卖」「最治愈的瞬间」时绝不产出切片残片或形容词标签', () => {
    const body = [
      '冬天窝在家里，与其点外卖，不如煮一杯热饮。',
      '这是最治愈的瞬间，适合做成冬季居家热饮。',
      '【话题标签】#冬季居家热饮 #三款简单暖身饮品 #最治愈 #瞬间 #其点外卖',
    ].join('\n');
    const structured = extractStructuredHashtags(body, 8);
    const fromBody = keywordHashtags(body, 8);
    const fromTopic = keywordHashtags('冬季居家热饮 三款简单暖身饮品', 8);
    const cleaned = sanitizeHashtags(['#其点外卖', '#最治愈', '#瞬间', '#冬季居家热饮', '#暖身饮品']);
    expect(structured.join(' ')).not.toMatch(/其点外卖|最治愈|瞬间/);
    expect(fromBody.join(' ')).not.toMatch(/其点外卖|最治愈|瞬间/);
    expect(cleaned).toEqual(['#冬季居家热饮', '#暖身饮品']);
    expect(structured).toEqual(['#冬季居家热饮', '#三款简单暖身饮品']);
    expect(fromTopic).toEqual(['#冬季居家热饮', '#三款简单暖身饮品']);
    expect(structured.every((tag) => /^#[\u4e00-\u9fff]{2,8}$/.test(tag))).toBe(true);
    expect(fromTopic.every((tag) => /^#[\u4e00-\u9fff]{2,8}$/.test(tag))).toBe(true);
  });
});
