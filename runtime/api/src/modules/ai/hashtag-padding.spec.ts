import { adaptBodyForPlatform } from './platform-adaptation';
import { extractStructuredHashtags, keywordHashtags, sanitizeHashtags } from './hashtags';

describe('半句标签被丢掉后用干净名词短语补齐', () => {
  const previous = process.env.MARKET_REGION;
  beforeEach(() => { delete process.env.MARKET_REGION; });
  afterEach(() => { if (previous === undefined) delete process.env.MARKET_REGION; else process.env.MARKET_REGION = previous; });

  it('模型给出的口语半句不会留下，并用主题里的干净标签补上', () => {
    const body = [
      '【本内容由 AI 生成】',
      '办公室久坐之后肩颈容易发紧，可以按这套动作慢慢放松。',
      '【话题标签】#又不想太麻烦 #下午三四点那种 #脖子不是自己 #手脚总是凉 #想喝点热',
    ].join('\n');
    const variant = adaptBodyForPlatform(body, 'xhs', '冬季养生 办公族护颈');
    expect(variant.hashtags.join('')).not.toMatch(/又不想太麻烦|下午三四点那种|脖子不是自己|手脚总是凉|想喝点热/);
    expect(variant.hashtags.length).toBeGreaterThan(0);
    expect(variant.hashtags.every((tag) => ['#冬季养生', '#办公族护颈', '#护颈指南', '#职场健康', '#肩颈放松'].includes(tag) || [...tag.replace(/^#/, '')].length <= 8)).toBe(true);
    expect(variant.hashtags.some((tag) => /冬季养生|办公族护颈|护颈/.test(tag))).toBe(true);
  });

  it('正文里的「与其点外卖」「最治愈的瞬间」不会变成话题，只用标题主题里的干净名词短语', () => {
    const body = [
      '【本内容由 AI 生成】',
      '冬天窝在家里，与其点外卖，不如自己煮三款简单暖身饮品。',
      '热气升起来的那一下，是最治愈的瞬间。',
      '【话题标签】#最治愈 #瞬间 #其点外卖',
    ].join('\n');
    const variant = adaptBodyForPlatform(body, 'xhs', '冬季居家热饮', '', { titles: ['三款简单暖身饮品'] });
    expect(variant.hashtags.join('')).not.toMatch(/其点外卖|最治愈|瞬间/);
    expect(variant.hashtags.length).toBeGreaterThan(0);
    expect(variant.hashtags.every((tag) => /^#[\u4e00-\u9fff]{2,8}$/.test(tag))).toBe(true);
    expect(variant.hashtags.some((tag) => /冬季居家热饮|暖身饮品|居家热饮/.test(tag))).toBe(true);
    expect(extractStructuredHashtags(body).join('')).not.toMatch(/其点外卖|最治愈|瞬间/);
    expect(keywordHashtags('冬天窝在家里，与其点外卖。最治愈的瞬间。', 8).join('')).not.toMatch(/其点外卖|最治愈|瞬间/);
    expect(sanitizeHashtags(variant.hashtags)).toEqual(variant.hashtags);
  });
});
