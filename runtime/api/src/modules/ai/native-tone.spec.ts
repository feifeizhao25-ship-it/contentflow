import { AI_TEXT_LABEL } from '../../common/ai-content-label';
import { listAiCliches, rewriteNativeTone, scoreNativeTone, stripAiCliches } from './native-tone';

const SAMPLE = [
  '在当今社会，随着内容创作的不断发展，众所周知，做好笔记非常重要。',
  '首先，我们要明确目标。其次，我们要准备素材。最后，综上所述，坚持就能看到变化。',
  '本文将从三个方面深度剖析底层逻辑，并给出一站式方案。',
].join('\n');

describe('去 AI 味重写与平台原生语感评分', () => {
  it('识别并去掉常见套话与机械总分总', () => {
    expect(listAiCliches(SAMPLE).length).toBeGreaterThan(3);
    const cleaned = stripAiCliches(SAMPLE);
    expect(cleaned).not.toMatch(/在当今社会|众所周知|综上所述|本文将从/);
    expect(cleaned).not.toMatch(/^首先/);
  });

  it('五个平台重写稿结构不同，且都保留 AI 标识', () => {
    const result = rewriteNativeTone({ text: SAMPLE, platforms: ['xhs', 'douyin', 'bilibili', 'wechat_mp', 'weixin'], topic: '手冲咖啡' });
    expect(result.variants).toHaveLength(5);
    const bodies = result.variants.map((item) => item.body);
    expect(new Set(bodies).size).toBe(5);
    for (const variant of result.variants) {
      expect(variant.body).toContain(AI_TEXT_LABEL);
      expect(variant.body).not.toMatch(/众所周知|综上所述/);
      expect(variant.score.dimensions.map((item) => item.name)).toEqual([
        '套话密度', '结构自然度', '平台语感匹配', '口语或书面匹配', '互动收束', '人工智能生成标识',
      ]);
      expect(variant.score.suggestions.every((line) => /[\u3400-\u9fff]/.test(line))).toBe(true);
    }
    expect(result.variants.find((item) => item.platform === 'douyin')?.body).toMatch(/先说结论：.+/);
    expect(result.variants.find((item) => item.platform === 'douyin')?.body).not.toMatch(/先说结论：。/);
    expect(result.variants.find((item) => item.platform === 'wechat_mp')?.body).not.toMatch(/开头摘要|^正文$|正文\n/m);
    expect(result.variants.find((item) => item.platform === 'wechat_mp')?.body).not.toContain('开头摘要');
    expect(result.notice).toMatch(/人工智能生成标识/);
  });

  it('缺少 AI 标识时评分给出可操作建议', () => {
    const scored = scoreNativeTone('今天把咖啡磨细一点，萃取会更稳。', 'xhs');
    expect(scored.aiLabelPresent).toBe(false);
    expect(scored.dimensions.find((item) => item.id === 'label')?.suggestion).toMatch(/必须补上/);
    expect(scored.total).toBeLessThan(100);
  });

  it('客户端传入 xiaohongshu 时按小红书规则评分和重写，不泄露英文平台名', () => {
    const scored = scoreNativeTone('今天把室温调低一点。先开窗通风。', 'xiaohongshu');
    expect(scored.platform).toBe('xhs');
    expect(scored.platformName).toBe('小红书');
    expect(scored.suggestions.join('\n')).toMatch(/小红书/);
    expect(scored.suggestions.join('\n')).not.toMatch(/xiaohongshu|B站/);
    expect(JSON.stringify(scored)).not.toMatch(/xiaohongshu/);

    const rewritten = rewriteNativeTone({ text: SAMPLE, platforms: ['xiaohongshu', 'wechat', 'douyin', 'bilibili'], topic: '室温' });
    expect(rewritten.originalScore.platformName).toBe('小红书');
    expect(rewritten.variants.map((item) => item.platform)).toEqual(['xhs', 'wechat_mp', 'douyin', 'bilibili']);
    expect(rewritten.variants.map((item) => item.platformName)).toEqual(['小红书', '公众号', '抖音', 'B站']);
    expect(rewritten.variants[0].body).toMatch(/。\n/);
    expect(JSON.stringify(rewritten)).not.toMatch(/xiaohongshu|"wechat"/);
    expect(rewritten.variants.every((item) => /[\u3400-\u9fff]/.test(item.platformName + item.title + item.notes.join('')))).toBe(true);
  });

  it('公众号重写稿不把结构占位词写进正文，抖音没有结论时不拼接空前缀', () => {
    const wechat = rewriteNativeTone({
      text: '开头摘要\n先把窗户关严。\n正文\n再看一眼温度计。',
      platforms: ['wechat_mp'],
      topic: '室温',
    });
    const wechatBody = wechat.variants[0].body;
    expect(wechatBody).not.toContain('开头摘要');
    expect(wechatBody).not.toMatch(/(?:^|\n)正文(?:\n|$)/);
    expect(wechatBody).toMatch(/窗户|温度计/);

    const douyin = rewriteNativeTone({ text: '。\n今天把咖啡磨细一点。', platforms: ['douyin'], topic: '咖啡' });
    expect(douyin.variants[0].body).not.toMatch(/先说结论：。/);
    expect(douyin.variants[0].body).toMatch(/先说结论：今天把咖啡磨细一点/);
  });

  it('带 AI 标识和结构标记开头时，三平台改写都不出现空结论前缀', () => {
    const text = [
      '【本内容由 AI 生成】',
      '【开场钩子】冬天露营先看保温杯能不能保温。',
      '【话题标签】#冬季露营 #保温杯',
      '选杯子先看容量和密封，再看出行天数。',
    ].join('\n');
    const result = rewriteNativeTone({ text, platforms: ['xhs', 'douyin', 'wechat_mp'], topic: '保温杯' });
    expect(result.variants).toHaveLength(3);
    for (const variant of result.variants) {
      expect(variant.body).not.toMatch(/先说结论：。/);
      expect(variant.body).not.toMatch(/先说结论：\s*$/m);
      expect(variant.body).not.toMatch(/先说结论：\s*\n/);
      expect(variant.body).toContain('【本内容由 AI 生成】');
    }
    const douyin = result.variants.find((item) => item.platform === 'douyin')?.body ?? '';
    expect(douyin).toMatch(/先说结论：冬天露营先看保温杯能不能保温/);
  });
});
