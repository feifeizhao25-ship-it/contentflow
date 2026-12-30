import { clipSrt, pickHighlightClips } from './clip-highlights';
import type { SttTranscript } from './clip-stt';

const transcript: SttTranscript = {
  text: '为什么很多人第一步就做错了。今天用三步讲清楚。先准备材料。然后按顺序操作。最后检查结果。记住这个关键细节。',
  duration: 90,
  segments: [
    { id: 0, start: 0, end: 8, speaker: 'S1', text: '为什么很多人第一步就做错了。' },
    { id: 1, start: 8, end: 18, speaker: 'S1', text: '今天用三步讲清楚。' },
    { id: 2, start: 18, end: 32, speaker: 'S1', text: '先准备材料。然后按顺序操作。' },
    { id: 3, start: 32, end: 48, speaker: 'S1', text: '最后检查结果。' },
    { id: 4, start: 48, end: 66, speaker: 'S1', text: '记住这个关键细节。' },
    { id: 5, start: 66, end: 90, speaker: 'S1', text: '按这三步做，结果会稳很多。' },
  ],
};

describe('高光切片算法', () => {
  it('输出 3 到 5 个片段，并带前 3 秒钩子、评分和五平台内容包', () => {
    const clips = pickHighlightClips(transcript, 90);
    expect(clips.length).toBeGreaterThanOrEqual(3);
    expect(clips.length).toBeLessThanOrEqual(5);
    for (const clip of clips) {
      expect(clip.end).toBeGreaterThan(clip.start);
      expect(clip.score).toBeGreaterThanOrEqual(0);
      expect(clip.score).toBeLessThanOrEqual(100);
      expect(clip.hook3s.length).toBeGreaterThan(0);
      expect(clip.reason.length).toBeGreaterThan(0);
      expect(clip.platforms.douyin.title).toBeTruthy();
      expect(clip.platforms.xhs.title).toBeTruthy();
      expect(clip.platforms.weixin.title).toBeTruthy();
      expect(clip.platforms.bilibili.title).toBeTruthy();
      expect(clip.platforms.kuaishou.title).toBeTruthy();
      expect(clip.platforms.douyin.title).not.toBe(clip.platforms.xhs.title);
    }
  });

  it('按片段窗口生成相对时间轴字幕', () => {
    const srt = clipSrt(transcript.segments, 8, 32);
    expect(srt).toContain('今天用三步讲清楚');
    expect(srt).toContain('00:00:00,000');
    expect(srt).not.toContain('为什么很多人第一步就做错了');
  });
});
