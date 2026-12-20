import { buildStoryboardShots, parseStoryboardJson } from './storyboard';

describe('多镜头分镜按正文生成且字幕不截半句', () => {
  const body = '冬天手脚容易凉，先从热水泡脚开始。白天少喝冰饮，改喝温水。晚上早睡，第二天精神会稳一些。';

  it('回退分镜使用正文完整句子，画面描述不再全部相同', () => {
    const shots = buildStoryboardShots('冬季手脚冰凉', body);
    expect(shots.length).toBeGreaterThanOrEqual(3);
    expect(new Set(shots.map((shot) => shot.visual)).size).toBe(shots.length);
    for (const shot of shots) {
      expect(shot.subtitle).toMatch(/[。！？]$/);
      expect(shot.voiceover).toMatch(/[。！？]$/);
      expect(shot.subtitle.includes('冬天手脚容易凉，先从热水泡脚开始') || shot.subtitle.length > 8).toBe(true);
    }
    expect(shots[0].subtitle).toContain('冬天手脚容易凉，先从热水泡脚开始。');
  });

  it('模型 JSON 解析后仍保留完整字幕句', () => {
    const shots = parseStoryboardJson(JSON.stringify({
      shots: [
        { visual: '开场泡脚', voiceover: '冬天手脚容易凉，先从热水泡脚开始。', subtitle: '冬天手脚容易凉，先从热水泡脚开始。', durationSeconds: 6 },
        { visual: '白天温水', voiceover: '白天少喝冰饮，改喝温水。', subtitle: '白天少喝冰饮，改喝温水。', durationSeconds: 6 },
        { visual: '早睡收尾', voiceover: '晚上早睡，第二天精神会稳一些。', subtitle: '晚上早睡，第二天精神会稳一些。', durationSeconds: 6 },
      ],
    }), '冬季手脚冰凉', body);
    expect(shots).toHaveLength(3);
    expect(shots![0].subtitle).toBe('冬天手脚容易凉，先从热水泡脚开始。');
  });
});
