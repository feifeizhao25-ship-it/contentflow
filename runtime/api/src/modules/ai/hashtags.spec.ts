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
});
