export interface StoryboardShot {
  index: number;
  visual: string;
  voiceover: string;
  durationSeconds: number;
  subtitle: string;
  jobId?: string | null;
  videoUrl?: string | null;
  status?: string;
}

export function buildStoryboardShots(topic: string, body = ''): StoryboardShot[] {
  const core = String(topic || '未命名主题').trim().slice(0, 40) || '未命名主题';
  const lines = String(body || '')
    .split(/[\n。！？]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 6)
    .slice(0, 4);
  const beats = lines.length >= 3 ? lines : [
    `先抛出「${core}」里最常见的一个误区`,
    `给出一个可以马上照做的步骤`,
    `用一个具体场景说明这样做的结果`,
    `收尾提醒观众按自己的情况核对后再行动`,
  ];
  return beats.slice(0, 6).map((line, index) => ({
    index: index + 1,
    visual: `镜头${index + 1}：围绕「${core}」拍摄，画面干净，主体清楚`,
    voiceover: line,
    durationSeconds: 6,
    subtitle: line.slice(0, 18),
    jobId: null,
    videoUrl: null,
    status: '未生成',
  }));
}
