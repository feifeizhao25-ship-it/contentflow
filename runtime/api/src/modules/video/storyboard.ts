export interface StoryboardShot {
  index: number;
  visual: string;
  voiceover: string;
  durationSeconds: number;
  subtitle: string;
  camera?: string;
  jobId?: string | null;
  videoUrl?: string | null;
  status?: string;
}

const SENTENCE_END = /[。！？!?]/;

export function completeSentence(text: string): string {
  const value = String(text || '').trim();
  if (!value) return '';
  if (SENTENCE_END.test(value.slice(-1))) return value;
  return `${value}。`;
}

export function splitFullSentences(text: string): string[] {
  const source = String(text || '').replace(/\s+/g, ' ').trim();
  if (!source) return [];
  const parts = source.split(/(?<=[。！？!?])/).map((item) => item.trim()).filter(Boolean);
  return parts.map((item) => completeSentence(item)).filter((item) => item.length >= 4);
}

function cameraFor(index: number): string {
  return ['[Push in]', '[Static shot]', '[Pan left]', '[Tracking shot]', '[Pull out]', '[Tilt down]'][index % 6];
}

function visualFor(topic: string, line: string, index: number, total: number): string {
  if (index === 0) return `开场钩子：围绕「${topic}」给出一个具体生活场景，主体清楚，${cameraFor(index)}`;
  if (index === total - 1) return `收尾画面：回到「${topic}」的可执行提醒，字幕完整可读，${cameraFor(index)}`;
  return `第${index + 1}镜：表现「${line.replace(/[。！？!?]$/, '')}」的动作或物品细节，不要重复上一镜构图，${cameraFor(index)}`;
}

/** 无模型时的回退：按完整句子切分正文，字幕与口播保持整句，绝不从半句切开。 */
export function buildStoryboardShots(topic: string, body = '', targetSeconds = 30): StoryboardShot[] {
  const core = String(topic || '未命名主题').trim().slice(0, 40) || '未命名主题';
  const sentences = splitFullSentences(body);
  const beats = sentences.length >= 3 ? sentences.slice(0, 6) : [
    completeSentence(`先说清楚「${core}」里最常见的一个误区`),
    completeSentence('给出一个可以马上照做的步骤'),
    completeSentence('用一个具体场景说明这样做之后的变化'),
    completeSentence('最后提醒观众按自己的情况核对后再行动'),
  ];
  const count = Math.min(6, Math.max(3, beats.length));
  const each = Math.max(4, Math.round(targetSeconds / count));
  return beats.slice(0, count).map((line, index) => ({
    index: index + 1,
    visual: visualFor(core, line, index, count),
    voiceover: line,
    durationSeconds: each,
    subtitle: line,
    camera: cameraFor(index),
    jobId: null,
    videoUrl: null,
    status: '未生成',
  }));
}

export function storyboardPrompt(input: { topic: string; body?: string; platform?: string; targetSeconds?: number }): string {
  const platform = input.platform || '抖音';
  const seconds = input.targetSeconds || 30;
  return [
    `请根据下面的真实正文，为「${platform}」写一条多镜头中文短视频分镜。`,
    `主题：${input.topic}`,
    input.body ? `正文：\n${input.body}` : '正文未提供时，只围绕主题写可拍摄的具体画面，不要空话。',
    `共 4 到 6 个镜头，总时长约 ${seconds} 秒。`,
    '每个镜头必须包含：visual（画面与运镜）、voiceover（完整口播句）、subtitle（与口播一致的完整字幕句）、durationSeconds、camera。',
    '第一镜是开场钩子，中间是核心要点和空镜提示，最后一镜收束。',
    '字幕和口播必须是完整句子，禁止从半句截断。',
    '只输出 JSON：{"title":"...","shots":[{"visual":"...","voiceover":"...","subtitle":"...","durationSeconds":6,"camera":"[Push in]"}]}',
  ].join('\n');
}

export function parseStoryboardJson(raw: string, topic: string, fallbackBody = ''): StoryboardShot[] | null {
  const text = String(raw || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    const rows = Array.isArray(parsed?.shots) ? parsed.shots : Array.isArray(parsed?.scenes) ? parsed.scenes : [];
    const shots: StoryboardShot[] = rows.slice(0, 6).map((row: any, index: number) => {
      const voiceover = completeSentence(String(row?.voiceover || row?.subtitle || '').trim());
      const subtitle = completeSentence(String(row?.subtitle || row?.voiceover || '').trim());
      const visual = String(row?.visual || '').trim();
      return {
        index: index + 1,
        visual: visual || visualFor(topic, voiceover, index, rows.length),
        voiceover,
        durationSeconds: Math.min(12, Math.max(3, Math.round(Number(row?.durationSeconds || row?.time) || 6))),
        subtitle: subtitle || voiceover,
        camera: String(row?.camera || cameraFor(index)),
        jobId: null,
        videoUrl: null,
        status: '未生成',
      };
    }).filter((shot: StoryboardShot) => shot.visual && shot.voiceover && shot.subtitle);
    return shots.length >= 3 ? shots : null;
  } catch {
    return buildStoryboardShots(topic, fallbackBody);
  }
}
