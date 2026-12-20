import { buildStoryboardShots, parseStoryboardJson, storyboardPrompt } from './storyboard';
import { StoryboardService } from './storyboard.service';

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

  it('分镜提示词带上真实正文，服务端也接收 content / sourceText', async () => {
    expect(storyboardPrompt({ topic: '番茄炒蛋', body: '先把番茄切块，鸡蛋打散。' })).toContain('先把番茄切块，鸡蛋打散。');
    const created: any[] = [];
    const prisma = {
      content: { findFirst: async () => ({ title: '番茄炒蛋', body: '先把番茄切块，鸡蛋打散。热锅凉油。' }) },
      videoStoryboard: {
        create: async ({ data }: any) => {
          created.push(data);
          return { id: 'sb1', title: data.title, platform: data.platform, shots: data.shots, created_at: new Date() };
        },
      },
    };
    const video = { generate: async () => ({ id: 'job1', status: 'completed' }) };
    const service = new StoryboardService(prisma as never, video as never);
    await service.create('t1', 'u1', { topic: '番茄炒蛋', sourceText: '先把番茄切块，鸡蛋打散。热锅凉油。', platform: 'douyin' });
    expect(created[0].shots[0].voiceover).toContain('番茄');
    await service.create('t1', 'u1', { title: '番茄炒蛋', contentId: 'c1', platform: 'douyin' });
    expect(created).toHaveLength(2);
  });
});
