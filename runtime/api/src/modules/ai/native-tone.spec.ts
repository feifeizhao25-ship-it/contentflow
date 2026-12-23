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
    expect(result.variants.find((item) => item.platform === 'douyin')?.body).toMatch(/先说结论/);
    expect(result.variants.find((item) => item.platform === 'wechat_mp')?.body).toMatch(/开头摘要/);
    expect(result.notice).toMatch(/人工智能生成标识/);
  });

  it('缺少 AI 标识时评分给出可操作建议', () => {
    const scored = scoreNativeTone('今天把咖啡磨细一点，萃取会更稳。', 'xhs');
    expect(scored.aiLabelPresent).toBe(false);
    expect(scored.dimensions.find((item) => item.id === 'label')?.suggestion).toMatch(/必须补上/);
    expect(scored.total).toBeLessThan(100);
  });
});
