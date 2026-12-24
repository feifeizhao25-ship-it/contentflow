import { PLATFORM_ADAPT_RULE_VERSION, adaptBodyForPlatform, adaptForPlatforms, adaptTitleForPlatform, platformRule, platformTitleLimit, sanitizePublishableBody, shortTopicTags, shortenToLimit } from './platform-adaptation';
import { adaptOnePlatform } from './variant-edit';
describe('platform-adaptation（批2 正文逐平台改写）', () => {
  const body = 'AI 生成：本文由人工智能生成\n第一段讲结论。\n第二段讲细节，内容比较长需要展开说明。';
  it('抖音压缩为口播长度且保留AI标识', () => {
    const v = adaptBodyForPlatform(body, 'douyin', '效率');
    expect(v.body).toContain('AI 生成'); expect(v.char_count).toBeLessThanOrEqual(320 + 20); expect(v.hashtags).toContain('#效率');
    expect(v.hashtags.join('')).not.toMatch(/冬天一到|空调暖风一吹|久坐加上低温|又不想太麻烦|下午三四点那种|脖子不是自己/);
    expect(v.title.length).toBeGreaterThan(0);
    expect(v.title).not.toMatch(/^(抖音|小红书|视频号|公众号|B站|微博|知乎)[:：]/);
  });
  it('公众号保留长文分段，话题是短标签', () => {
    const v = adaptBodyForPlatform(body, 'wechat_mp', '效率');
    expect(v.body).toContain('\n\n');
    expect(v.hashtags.length).toBeGreaterThan(0);
    expect(v.hashtags.every((tag) => [...tag.replace(/^#/, '')].length <= 8)).toBe(true);
    expect(v.title.length).toBeGreaterThan(0);
  });
  it('多平台输出各一份且平台不重复', () => {
    expect(adaptForPlatforms(body, ['xhs', 'xhs', 'weibo']).map(v=>v.platform)).toEqual(['xhs','weibo']);
  });
  it('每一版都标出同一套改写规则版本，正文仍按平台不同', () => {
    const douyin = adaptBodyForPlatform(body, 'douyin', '效率');
    const mp = adaptBodyForPlatform(body, 'wechat_mp', '效率');
    expect(douyin.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
    expect(mp.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
    expect(douyin.notes.join(' ')).toContain(PLATFORM_ADAPT_RULE_VERSION);
    expect(douyin.body).not.toBe(mp.body);
  });
  it('小红书版本的标题和正文都落在上限内', () => {
    delete process.env.MARKET_REGION;
    const title = '工厂设备巡检表怎么设计，班组长才愿意每天填？这3个坑别踩';
    const body = `【本内容由 AI 生成】\n${'班组长每天填写巡检表。'.repeat(80)}`;
    const variant = adaptOnePlatform(body, 'xhs', '巡检', undefined, title);
    expect([...variant.title].length).toBeLessThanOrEqual(20);
    expect(variant.title.length).toBeGreaterThan(0);
    expect(variant.body.length).toBeLessThanOrEqual(1000);
    expect(variant.body).not.toContain('按小红书改写');
    expect(variant.notes.join('\n')).toContain('按小红书改写');
    const shortened = shortenToLimit(title, 20);
    expect(shortened).not.toBe(title);
    expect(title.startsWith(shortened)).toBe(true);
    expect([...shortened].length).toBeGreaterThanOrEqual(14);
    expect([...shortened].length).toBeLessThanOrEqual(20);
    const douyin = adaptOnePlatform(body, 'douyin', '巡检', undefined, title);
    expect([...douyin.title].length).toBeLessThanOrEqual(50);
    expect(douyin.body.length).toBeLessThanOrEqual(300);
  });

  it('34 字小红书标题停在靠近 20 字的句读，不退回只有 9 字', () => {
    const earlyOnly = '一二三四五六七八九，后半句一直写到三十四个字不再出现句读符号啊啊啊啊';
    expect([...earlyOnly].length).toBe(34);
    const kept = shortenToLimit(earlyOnly, 20);
    expect(earlyOnly.startsWith(kept)).toBe(true);
    expect([...kept].length).toBeGreaterThanOrEqual(14);
    expect([...kept].length).toBeLessThanOrEqual(20);
    expect([...kept].length).toBeGreaterThan(9);

    const nearer = '一二三四五六七八九，十一十二十三，十五十六七八九十继续写完标题啊啊啊';
    expect([...nearer].length).toBe(34);
    expect(shortenToLimit(nearer, 20)).toBe('一二三四五六七八九，十一十二十三');
    const overFifty = `${'一二三四五六七八九，'}${'十'.repeat(50)}`;
    const withinFifty = shortenToLimit(overFifty, 50);
    expect([...withinFifty].length).toBeGreaterThanOrEqual(14);
    expect([...withinFifty].length).toBeLessThanOrEqual(50);
    expect([...withinFifty].length).toBeGreaterThan(9);
    expect(shortenToLimit('短标题', 20)).toBe('短标题');
    const thermos = '2026年冬季户外露营保温杯选购与保暖实战完整指南';
    const thermosTitle = shortenToLimit(thermos, 20);
    expect([...thermosTitle].length).toBeLessThanOrEqual(20);
    expect(thermos.startsWith(thermosTitle)).toBe(true);
    expect(thermosTitle.endsWith('与') || thermosTitle.endsWith('和') || thermosTitle.endsWith('及') || thermosTitle.endsWith('或') || thermosTitle.endsWith('的') || thermosTitle.endsWith('、')).toBe(false);
    expect(thermosTitle.length).toBeGreaterThan(0);
    const outdoor = '出发前请先看完这份露营清单帮助您的户外体验更从容一些';
    const clipped = shortenToLimit(outdoor, 20);
    expect([...clipped].length).toBeLessThanOrEqual(20);
    expect(clipped.endsWith('户外体')).toBe(false);
    expect(outdoor.startsWith(clipped)).toBe(true);
    expect(clipped.endsWith('的') || clipped.endsWith('体验') || [...clipped].length < 20).toBe(true);
  });

  it('长主题拆成短标签，标题不带平台前缀，正文不在半句截断', () => {
    delete process.env.MARKET_REGION;
    const topic = '抖音：工厂设备巡检表怎么设计，班组长才愿意每天填';
    const tags = shortTopicTags(topic, 5);
    expect(tags.length).toBeGreaterThanOrEqual(3);
    expect(tags.length).toBeLessThanOrEqual(5);
    expect(tags.join('')).not.toContain('工厂设备巡检表怎么设计');
    expect(tags.every((tag) => [...tag.replace(/^#/, '')].length <= 8)).toBe(true);
    const title = adaptTitleForPlatform(topic, '先把巡检表放在班前会。', 'douyin');
    expect(title.startsWith('抖音')).toBe(false);
    expect(title.length).toBeGreaterThan(0);
    const spoken = `AI 生成：本文由人工智能生成\n${'班组长每天填写巡检表。'.repeat(40)}`;
    const douyin = adaptBodyForPlatform(spoken, 'douyin', topic);
    const weixin = adaptBodyForPlatform(spoken, 'weixin', topic);
    expect(douyin.body.length).toBeLessThanOrEqual(300);
    expect(weixin.body.length).toBeLessThanOrEqual(300);
    expect(douyin.body.includes('班组长每天填写巡检') ? douyin.body.includes('班组长每天填写巡检表。') : true).toBe(true);
    expect(weixin.body.includes('班组长每天填写巡检') ? weixin.body.includes('班组长每天填写巡检表。') : true).toBe(true);
    expect(douyin.body).toContain('AI 生成');
    expect(douyin.title).not.toMatch(/^抖音[:：]/);
    const platforms = ['douyin', 'xhs', 'weixin', 'wechat_mp', 'bilibili', 'weibo', 'zhihu'];
    for (const platform of platforms) {
      const variant = adaptBodyForPlatform('AI 生成\n先说结论，再给一个能照做的步骤。', platform, '巡检表');
      expect(variant.title.length).toBeGreaterThan(0);
      expect(variant.title).not.toMatch(/^(抖音|小红书|视频号|公众号|B站|微博|知乎)[:：]/);
      expect(variant.hashtags.length).toBeGreaterThan(0);
    }
  });

  it('平台标题来自干净标题，正文是完整适配稿，标签不带违禁词和四字残片', () => {
    delete process.env.MARKET_REGION;
    const topic = '为本店蜂蜜写一条用短视频成都打工人午饭别全网最低价国家级品质包治百病';
    const sliced = shortTopicTags(topic, 8);
    for (const piece of ['为本店蜂', '蜜写一条', '用短视频', '成都打工', '人午饭别', '全网最低价', '国家级', '包治百病']) {
      expect(sliced.map((tag) => tag.replace(/^#/, ''))).not.toContain(piece);
    }
    expect(sliced).toContain('#本店蜂蜜');
    const shoulder = adaptBodyForPlatform('冬天一到，办公室的空调暖风一吹，肩颈反而比夏天更僵。久坐加上低温让肌肉更容易紧绷。', 'xhs', '冬季办公室久坐人群的肩颈放松小技巧');
    expect(shoulder.hashtags.join(' ')).not.toMatch(/冬天一到|空调暖风一吹|久坐加上/);
    expect(shoulder.hashtags.every((tag) => [...tag.replace(/^#/, '')].length <= 8)).toBe(true);
    const script = [
      'AI 生成：本文由人工智能生成',
      '这是一支面向成都写字楼周边上班族的午间短视频深度脚本草稿。',
      '【开场钩子】中午只有四十分钟，别在工位上将就。',
      '【话题标签】#全网最低价 #蜂蜜 #蜂蜜午间 #国家级品质 #包治百病 #成都打工人',
      '写字楼旁边有单人座位；插座在桌下；汤面十分钟能取。',
      '你中午一般怎么吃？',
    ].join('\n');
    const titles = ['抖音：四十分钟的正经午饭', '写字楼午饭别将就（小红书）', '2026年蜂蜜促销标题（抖音）'];
    const platforms = ['douyin', 'weixin', 'xhs', 'wechat_mp', 'bilibili', 'weibo', 'zhihu'];
    for (const platform of platforms) {
      const variant = adaptBodyForPlatform(script, platform, topic, '', { titles, avoidTerms: ['午间'] });
      expect(variant.title.length).toBeGreaterThan(0);
      expect(variant.title).not.toContain('这是一支');
      expect(variant.title).not.toMatch(/^(抖音|小红书|视频号|公众号|B站|微博|知乎)[:：]/);
      expect(variant.title).not.toMatch(/[（(](抖音|小红书|视频号|公众号|B站|微博|知乎)[）)]/);
      expect(variant.body).toContain('AI 生成');
      expect(variant.body).not.toContain('这是一支面向');
      expect(variant.body).not.toContain('短视频脚本草稿');
      expect(variant.body).toContain('中午只有四十分钟，别在工位上将就');
      expect(variant.body).toContain('你中午一般怎么吃？');
      if (variant.body.includes('旁边有单人座位')) expect(variant.body).toContain('汤面十分钟能取');
      expect(variant.body.endsWith('旁边有单人座位；')).toBe(false);
      expect(variant.hashtags.join('')).not.toMatch(/全网最低|国家级|包治百病|午间|又不想太麻烦|下午三四点那种|脖子不是自己/);
      expect(variant.hashtags.every((tag) => !/不想|不是|自己|那种|三四点/.test(tag))).toBe(true);
      expect(variant.hashtags).toContain('#蜂蜜');
      expect(variant.hashtags).toContain('#成都打工人');
      expect(variant.hashtags.every((tag) => [...tag.replace(/^#/, '')].length <= 8)).toBe(true);
    }
    expect(adaptBodyForPlatform(script, 'douyin', topic, '', { titles }).title).toBe('四十分钟的正经午饭');
    expect(adaptBodyForPlatform(script, 'xhs', topic, '', { titles }).title).toBe('写字楼午饭别将就');
    const douyin = adaptBodyForPlatform(script, 'douyin', topic, '', { titles });
    const weixin = adaptBodyForPlatform(script, 'weixin', topic, '', { titles });
    expect(douyin.body.length).toBeLessThanOrEqual(300);
    expect(weixin.body.length).toBeLessThanOrEqual(300);
  });

  it('短视频正文把钩子和小节标题拆开，压缩后不以悬空标题收尾', () => {
    delete process.env.MARKET_REGION;
    const huge = `${'这'.repeat(400)}。`;
    const raw = [
      'AI 生成：本文由人工智能生成',
      '午饭后要不要下楼走两步？午饭后的温蜂蜜水，写字楼楼下就有一、这支片子在说什么',
      '温蜂蜜水在写字楼楼下就能买到。',
      '二、为什么这个场景值得拍',
      huge,
    ].join('\n');
    for (const platform of ['douyin', 'weixin']) {
      const variant = adaptBodyForPlatform(raw, platform, '温蜂蜜水');
      expect(variant.body).toMatch(/下楼走两步？\n/);
      expect(variant.body).not.toContain('就有一、');
      expect(variant.body).not.toContain('二、为什么这个场景值得拍');
      expect(variant.body.length).toBeLessThanOrEqual(300);
      const prose = variant.body.split('\n').map((line) => line.trim()).filter((line) => line && !/^AI\s*生成|人工智能生成/.test(line) && !/^按.+改写。/.test(line) && !/^#/.test(line));
      expect(prose[prose.length - 1]).toMatch(/[。！？]$/);
      expect(variant.notes.join(' ')).toContain(`已按${platform === 'douyin' ? '抖音' : '视频号'}上限停在完整句子`);
    }
  });

  it('发布前核对清单和它前面的悬空「七、结尾」不进入可发布正文', () => {
    delete process.env.MARKET_REGION;
    const raw = [
      'AI 生成：本文由人工智能生成',
      '温蜂蜜水适合午饭后喝，写字楼楼下就能买到。',
      '七、结尾',
      '发布前核对清单',
      '1. 评论区置顶内容核对',
      '2. 是否未编造平台规则或宣称已通过合规审核',
      '发布前检查清单',
      '- 自查清单',
    ].join('\n');
    for (const platform of ['wechat_mp', 'bilibili', 'weibo', 'zhihu', 'xhs']) {
      const variant = adaptBodyForPlatform(raw, platform, '蜂蜜');
      expect(variant.body).toContain('温蜂蜜水适合午饭后喝，写字楼楼下就能买到。');
      expect(variant.body).not.toContain('发布前核对清单');
      expect(variant.body).not.toContain('发布前检查清单');
      expect(variant.body).not.toContain('自查清单');
      expect(variant.body).not.toContain('评论区置顶内容核对');
      expect(variant.body).not.toContain('是否未编造平台规则');
      expect(variant.body).not.toContain('七、结尾');
      expect(variant.body).not.toContain(`按${{ wechat_mp: '公众号', bilibili: 'B站', weibo: '微博', zhihu: '知乎', xhs: '小红书' }[platform]}改写`);
      expect(variant.notes.join('\n')).toContain(`按${{ wechat_mp: '公众号', bilibili: 'B站', weibo: '微博', zhihu: '知乎', xhs: '小红书' }[platform]}改写`);
    }
  });

  it('标题里落单的后引号会补回前引号', () => {
    delete process.env.MARKET_REGION;
    expect(adaptTitleForPlatform('蜂蜜', '正文。', 'douyin', ['国家级认证”保健品别急着信'])).toBe('“国家级认证”保健品别急着信');
    expect(adaptTitleForPlatform('蜂蜜', '【开场钩子】国家级认证”别急着信。', 'xhs')).toBe('“国家级认证”别急着信');
  });

  it('视频号正文压缩后不留下连续的空小节标题', () => {
    delete process.env.MARKET_REGION;
    const blocked = `${'位置和动线要顺着人流走镜头才跟得上这段故意写长'.repeat(20)}。`;
    const warm = `${'温是为了不刺激肠胃太烫太凉都不合适这段同样写长'.repeat(20)}。`;
    const raw = [
      'AI 生成：本文由人工智能生成',
      '午饭后拍温蜂蜜水，先看怎么走、水怎么喝。',
      '第一个关键是位置和动线。',
      blocked,
      '第二个关键是“温”这个字。',
      warm,
      '首先，位置和动线。',
      blocked,
      '其次，水温。',
      warm,
    ].join('\n');
    for (const platform of ['weixin', 'douyin']) {
      const variant = adaptBodyForPlatform(raw, platform, '温蜂蜜水');
      expect(variant.body).toContain('午饭后拍温蜂蜜水，先看怎么走、水怎么喝。');
      expect(variant.body).not.toContain('第一个关键是位置和动线');
      expect(variant.body).not.toContain('第二个关键是“温”这个字');
      expect(variant.body).not.toContain('首先，位置和动线');
      expect(variant.body).not.toContain('其次，水温');
      expect(variant.body).toContain('你遇到过类似情况吗？评论区聊聊。');
      expect(variant.body.length).toBeLessThanOrEqual(300);
      const prose = variant.body.split('\n').map((line) => line.trim()).filter((line) => line && !/^AI\s*生成|人工智能生成/.test(line) && !/^按.+改写。/.test(line) && !/^#/.test(line));
      expect(prose[prose.length - 1]).toMatch(/[。！？]$/);
    }
  });

  it('视频号正文不留下要点标题和截断残句', () => {
    delete process.env.MARKET_REGION;
    const blocked = `${'是产地工艺还是某张检测报告广告通常不会写出来这段继续写长'.repeat(40)}。`;
    const raw = [
      'AI 生成：本文由人工智能生成',
      '保健品广告里的“国家级”三个字，常常什么都没写清楚。',
      '第一点，先弄明白“国家级”这三个字在广告里有多模糊。',
      '认的什么？',
      blocked,
    ].join('\n');
    for (const platform of ['weixin', 'douyin', 'xhs']) {
      const variant = adaptBodyForPlatform(raw, platform, '广告用词');
      expect(variant.body).toContain('常常什么都没写清楚。');
      expect(variant.body).not.toContain('第一点，先弄明白');
      expect(variant.body).not.toContain('认的什么');
      expect(variant.body.length).toBeLessThanOrEqual(platform === 'xhs' ? 1000 : 300);
    }
  });

  it('小红书正文不以没有下文的要点标题收尾', () => {
    delete process.env.MARKET_REGION;
    const blocked = `${'看广告有没有写明部门批号和标准名称这段故意写长放不进正文'.repeat(40)}。`;
    const raw = [
      'AI 生成：本文由人工智能生成',
      '保健品广告里的“国家级”不能当成效果承诺。',
      '第四点，教你几个当场能用的识别动作。',
      blocked,
      '第三步，先看配料表。',
      blocked,
      '第五招，当场问三句话。',
      blocked,
      '第一条，别只看形容词。',
      blocked,
    ].join('\n');
    for (const platform of ['xhs', 'weixin', 'douyin']) {
      const variant = adaptBodyForPlatform(raw, platform, '广告用词');
      expect(variant.body).toContain('不能当成效果承诺。');
      expect(variant.body).not.toContain('第四点，教你几个当场能用的识别动作');
      expect(variant.body).not.toContain('第三步，先看配料表');
      expect(variant.body).not.toContain('第五招，当场问三句话');
      expect(variant.body).not.toContain('第一条，别只看形容词');
      expect(variant.body.length).toBeLessThanOrEqual(platform === 'xhs' ? 1000 : 300);
    }
  });

  it('实测里的悬空引导句和残句在清洗后停在上一句完整正文', () => {
    const closing = '你遇到过类似情况吗？评论区聊聊。';
    const stacked = sanitizePublishableBody([
      'AI 生成：本文由人工智能生成',
      '午饭后拍温蜂蜜水，先看怎么走、水怎么喝。',
      '第一个关键是位置和动线。',
      '第二个关键是“温”这个字。',
      closing,
      '按视频号改写。请人工确认这一版后再发布。',
    ].join('\n'));
    expect(stacked).toContain('午饭后拍温蜂蜜水，先看怎么走、水怎么喝。');
    expect(stacked).not.toContain('第一个关键是位置和动线');
    expect(stacked).not.toContain('第二个关键是“温”这个字');
    expect(stacked).toContain(closing);
    expect(stacked).toContain('按视频号改写。');

    const fragment = sanitizePublishableBody([
      '保健品广告里的“国家级”三个字，常常什么都没写清楚。',
      '第一点，先弄明白“国家级”这三个字在广告里有多模糊。',
      '认的什么？',
    ].join('\n'));
    expect(fragment).toBe('保健品广告里的“国家级”三个字，常常什么都没写清楚。');

    const half = sanitizePublishableBody([
      '保健品广告里的“国家级”三个字，常常什么都没写清楚。',
      '第一点，先弄明白“国家级”这三个字在广告里有多模糊。',
      '镜头才跟到这',
    ].join('\n'));
    expect(half).toBe('保健品广告里的“国家级”三个字，常常什么都没写清楚。');

    const xhs = sanitizePublishableBody([
      '保健品广告里的“国家级”不能当成效果承诺。',
      '第四点，教你几个当场能用的识别动作。',
    ].join('\n'));
    expect(xhs).toBe('保健品广告里的“国家级”不能当成效果承诺。');

    const discourse = sanitizePublishableBody([
      '午饭后先看两件事。',
      '首先，位置和动线。',
      '其次，水温。',
      '最后。',
      '另外：',
    ].join('\n'));
    expect(discourse).toBe('午饭后先看两件事。');
  });

  it('有下文的引导句和自带解释的单句会留下', () => {
    delete process.env.MARKET_REGION;
    const kept = sanitizePublishableBody([
      '第一个关键是位置和动线。',
      '人往哪走，镜头就往哪放。',
      '第二个关键是“温”这个字。',
      '水温要刚好能入口。',
    ].join('\n'));
    expect(kept).toContain('第一个关键是位置和动线。');
    expect(kept).toContain('人往哪走，镜头就往哪放。');
    expect(kept).toContain('第二个关键是“温”这个字。');
    expect(kept).toContain('水温要刚好能入口。');
    const stackedOnBody = sanitizePublishableBody([
      '第一个关键是位置和动线。',
      '第二个关键是“温”这个字。',
      '水温要刚好能入口。',
    ].join('\n'));
    expect(stackedOnBody).not.toContain('第一个关键是位置和动线');
    expect(stackedOnBody).toContain('第二个关键是“温”这个字。');
    expect(stackedOnBody).toContain('水温要刚好能入口。');

    const explained = '第一个关键是把插座留在桌下，汤面十分钟就能取。';
    expect(sanitizePublishableBody(explained)).toBe(explained);
    const sole = '第四点，教你几个当场能用的识别动作。';
    expect(sanitizePublishableBody(sole)).toBe(sole);
    expect(sanitizePublishableBody('你中午一般怎么吃？')).toBe('你中午一般怎么吃？');
    expect(sanitizePublishableBody('第一点五毫升就够，不必再加。')).toBe('第一点五毫升就够，不必再加。');

    for (const platform of ['weixin', 'douyin', 'xhs']) {
      const withBody = adaptBodyForPlatform([
        'AI 生成：本文由人工智能生成',
        '第四点，教你几个当场能用的识别动作。',
        '先看有没有部门，再看批号，最后看标准名。',
      ].join('\n'), platform, '识别');
      expect(withBody.body).toContain('第四点，教你几个当场能用的识别动作。');
      expect(withBody.body).toContain('先看有没有部门，再看批号，最后看标准名。');
      const single = adaptBodyForPlatform(`AI 生成：本文由人工智能生成\n${explained}`, platform, '午饭');
      expect(single.body).toContain(explained);
      const onlyLead = adaptBodyForPlatform(`AI 生成：本文由人工智能生成\n${sole}`, platform, '识别');
      expect(onlyLead.body).toContain(sole);
    }
  });

  it('压缩时按顺序停住，不跳过解释去捡后面的短句，文末也不留悬空引导', () => {
    delete process.env.MARKET_REGION;
    const proseOf = (body: string) => body.split('\n').map((line) => line.trim()).filter((line) => line && !/^AI\s*生成|人工智能生成/.test(line) && !/^按.+改写。/.test(line) && !/^#/.test(line));
    const overBudget = `${'人往哪走镜头就往哪放温水放在取餐动线旁边别让观众找不到'.repeat(50)}。`;

    const honey = [
      'AI 生成：本文由人工智能生成',
      '午饭后拍温蜂蜜水，先看怎么走、水怎么喝。',
      '第一件事是位置和动线。',
      overBudget,
      '记住先看人往哪走。',
    ].join('\n');
    const xhsHoney = adaptBodyForPlatform(honey, 'xhs', '温蜂蜜水');
    expect(xhsHoney.body).toContain('午饭后拍温蜂蜜水，先看怎么走、水怎么喝。');
    expect(xhsHoney.body).not.toContain('第一件事是位置和动线');
    expect(xhsHoney.body).not.toContain('记住先看人往哪走');
    expect(xhsHoney.body).not.toContain('人往哪走镜头就往哪放');
    expect(xhsHoney.body.length).toBeLessThanOrEqual(1000);
    expect(proseOf(xhsHoney.body).at(-1)).toMatch(/[。！？]$/);

    const trick = `${'第一种套路是把研究机构的名字写得很大却不写批准文号和适用范围'.repeat(12)}。`;
    const debunk = [
      'AI 生成：本文由人工智能生成',
      '保健品广告里的国家级三个字，常常什么都没写清楚。',
      '常见的套路有三种。',
      trick,
      trick.replace('第一种', '第二种'),
      trick.replace('第一种', '第三种'),
      '那普通人怎么快速判断？',
      '看批准文号，别只看形容词。',
    ].join('\n');
    for (const platform of ['douyin', 'weixin'] as const) {
      const variant = adaptBodyForPlatform(debunk, platform, '广告套路');
      expect(variant.body).toContain('常常什么都没写清楚。');
      expect(variant.body).not.toContain('常见的套路有三种');
      expect(variant.body).not.toContain('那普通人怎么快速判断');
      expect(variant.body).not.toContain('看批准文号，别只看形容词');
      expect(variant.body).not.toContain('第一种套路是把研究机构');
      expect(variant.body).toContain('你遇到过类似情况吗？评论区聊聊。');
      expect(variant.body.length).toBeLessThanOrEqual(300);
      const prose = proseOf(variant.body);
      expect(prose.at(-1)).toMatch(/[。！？]$/);
      expect(prose.at(-1)).not.toMatch(/有三种|怎么快速判断/);
    }

    for (const question of ['怎么辨别？', '该怎么避坑？', '为什么会这样？', '那普通人怎么快速判断？']) {
      const boundary = [
        'AI 生成：本文由人工智能生成',
        '保健品广告里的国家级三个字，常常什么都没写清楚。',
        question,
        trick,
        '看批准文号，别只看形容词。',
      ].join('\n');
      const variant = adaptBodyForPlatform(boundary, 'weixin', '广告套路');
      expect(variant.body).toContain('常常什么都没写清楚。');
      expect(variant.body).not.toContain(question.slice(0, -1));
      expect(variant.body).not.toContain('看批准文号，别只看形容词');
      expect(variant.body).toContain('你遇到过类似情况吗？评论区聊聊。');
      expect(variant.body.length).toBeLessThanOrEqual(300);
    }

    const readerQuestion = [
      'AI 生成：本文由人工智能生成',
      '保健品广告里的国家级三个字，常常什么都没写清楚。',
      '你中午一般怎么吃？',
      trick,
      '这句不该被跳着捡回来。',
    ].join('\n');
    const keptReader = adaptBodyForPlatform(readerQuestion, 'douyin', '午饭');
    expect(keptReader.body).toContain('你中午一般怎么吃？');
    expect(keptReader.body).not.toContain('这句不该被跳着捡回来');
    expect(keptReader.body).not.toContain('你遇到过类似情况吗？评论区聊聊。');

    const third = `${'第三，对照公开批件核对名称剂型和有效期不要只听销售口头承诺'.repeat(40)}。`;
    const actions = [
      'AI 生成：本文由人工智能生成',
      '识别广告不能只听销售怎么说。',
      '记住三个动作。',
      '第一，先看批准文号是否写在包装上。',
      '第二，再看适用人群和禁忌有没有写全。',
      third,
      '这三个动作花不了几分钟，但能挡掉大部分坑。',
    ].join('\n');
    const xhsActions = adaptBodyForPlatform(actions, 'xhs', '识别广告');
    expect(xhsActions.body).toContain('记住三个动作。');
    expect(xhsActions.body).toContain('第一，先看批准文号是否写在包装上。');
    expect(xhsActions.body).toContain('第二，再看适用人群和禁忌有没有写全。');
    expect(xhsActions.body.indexOf('第一，')).toBeLessThan(xhsActions.body.indexOf('第二，'));
    expect(xhsActions.body).not.toContain('第三，');
    expect(xhsActions.body).not.toContain('这三个动作花不了几分钟');
    expect(xhsActions.body.length).toBeLessThanOrEqual(1000);
    const actionProse = proseOf(xhsActions.body);
    expect(actionProse.at(-1)).toBe('你遇到过类似情况吗？评论区聊聊。');
    expect(actionProse.at(-2)).toBe('第二，再看适用人群和禁忌有没有写全。');

    const openingTooLong = [
      'AI 生成：本文由人工智能生成',
      overBudget,
      '温蜂蜜水在写字楼楼下就能买到。',
      '二、为什么这个场景值得拍',
      overBudget,
      '这句不该被跳着捡回来。',
    ].join('\n');
    const picked = adaptBodyForPlatform(openingTooLong, 'douyin', '温蜂蜜水');
    expect(picked.body).toContain('温蜂蜜水在写字楼楼下就能买到。');
    expect(picked.body).not.toContain('这句不该被跳着捡回来');
    expect(picked.body).not.toContain('为什么这个场景值得拍');
    expect(picked.body.length).toBeLessThanOrEqual(300);
  });

  it('报数量的引导句和「第X件事」没有下文时从文末去掉，互动问句留下', () => {
    expect(sanitizePublishableBody([
      '午饭后先看动线。',
      '第一件事是位置和动线。',
    ].join('\n'))).toBe('午饭后先看动线。');

    for (const intro of ['常见的套路有三种。', '记住三个动作。', '主要有以下几点。', '关键看这三点。', '总结下来有三条。', '有三种。']) {
      expect(sanitizePublishableBody(`先看批准文号。\n${intro}`)).toBe('先看批准文号。');
    }
    expect(sanitizePublishableBody('先看清楚。\n我有两个苹果。')).toBe('先看清楚。\n我有两个苹果。');
    expect(sanitizePublishableBody('你中午一般怎么吃？')).toBe('你中午一般怎么吃？');
    expect(sanitizePublishableBody('你遇到过类似情况吗？评论区聊聊。')).toBe('你遇到过类似情况吗？评论区聊聊。');
    expect(sanitizePublishableBody('午饭后要不要下楼走两步？')).toBe('午饭后要不要下楼走两步？');
    expect(sanitizePublishableBody('第四点，教你几个当场能用的识别动作。')).toBe('第四点，教你几个当场能用的识别动作。');
    const explained = '第一个关键是把插座留在桌下，汤面十分钟就能取。';
    expect(sanitizePublishableBody(explained)).toBe(explained);
  });

  it('视频号压缩保留第一招，不会直接跳到后面的解释', () => {
    delete process.env.MARKET_REGION;
    const filler = '先把窗户缝贴严，再看暖气片是否被家具挡住。';
    const body = [
      '【本内容由 AI 生成】',
      `下面这5个方法，能让北方的屋子暖和又不干燥。${filler.repeat(6)}`,
      '第一招，进门先把温度调到二十二度左右。',
      '很多人习惯一进屋就把温度调到很高，房间反而更干。',
      '第二招，在暖气片旁边放一盆清水。',
      '清水会慢慢补上室内的湿度。',
      '第三招，睡觉前再把温度降两度。',
    ].join('\n');
    const variant = adaptBodyForPlatform(body, 'weixin', '冬季室内取暖');
    expect(variant.body.length).toBeLessThanOrEqual(300);
    const lead = variant.body.indexOf('第一招');
    const habit = variant.body.indexOf('很多人习惯一进屋就把温度调到很高');
    const second = variant.body.indexOf('第二招');
    if (habit >= 0 || second >= 0) {
      expect(lead).toBeGreaterThanOrEqual(0);
      if (habit >= 0) expect(lead).toBeLessThan(habit);
      if (second >= 0) expect(lead).toBeLessThan(second);
    }
    expect(variant.body).toContain('下面这5个方法');
  });

  it('国际版的规则版本说明是英文', () => {
    const previous = process.env.MARKET_REGION;
    process.env.MARKET_REGION = 'global';
    try {
      const variant = adaptBodyForPlatform('AI generated\nA quiet desk.', 'tiktok', 'desk');
      expect(variant.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
      expect(variant.notes.join(' ')).toMatch(/Rewrite guide/);
      expect(variant.notes.join(' ')).not.toMatch(/[㐀-鿿]/);
    } finally {
      if (previous === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = previous;
    }
  });

  it('xiaohongshu、wechat 等别名归一成中文平台规则，不回传英文平台名', () => {
    delete process.env.MARKET_REGION;
    expect(platformRule('xiaohongshu').name).toBe('小红书');
    expect(platformTitleLimit('xiaohongshu')).toBe(20);
    expect(platformRule('wechat').name).toBe('公众号');
    expect(platformRule('wechat_mp').name).toBe('公众号');
    expect(platformRule('douyin').name).toBe('抖音');
    expect(platformRule('bilibili').name).toBe('B站');
    expect(platformRule('weibo').name).toBe('微博');
    expect(platformRule('zhihu').name).toBe('知乎');
    expect(platformRule('kuaishou').name).toBe('快手');
    expect(platformRule('toutiao').name).toBe('头条号');
    expect(platformRule('jinritoutiao').name).toBe('头条号');
    const variant = adaptBodyForPlatform('【本内容由 AI 生成】\n今天把室温调低一点。先开窗通风。', 'xiaohongshu', '室温');
    expect(variant.platform).toBe('xhs');
    expect(JSON.stringify(variant)).not.toMatch(/xiaohongshu/);
  });
});
