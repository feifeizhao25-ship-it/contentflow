import type { SttSegment, SttTranscript } from './clip-stt';

export const CLIP_PLATFORMS = ['douyin', 'xhs', 'weixin', 'bilibili', 'kuaishou'] as const;
export type ClipPlatform = (typeof CLIP_PLATFORMS)[number];

export interface PlatformClipPack {
  title: string;
  topics: string[];
  caption: string;
}

export interface HighlightClip {
  index: number;
  start: number;
  end: number;
  duration: number;
  hook3s: string;
  score: number;
  reason: string;
  transcript: string;
  platforms: Record<ClipPlatform, PlatformClipPack>;
  videoUrl?: string | null;
}

const HOOK_WORDS = ['为什么', '千万别', '一定要', '秘密', '真相', '注意', '第一', '竟然', '别再', '关键', '记住', '其实', '错了', '马上', '三步'];
const MIN_CLIP = 12;
const TARGET_CLIP = 28;
const MAX_CLIP = 45;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function textInRange(segments: SttSegment[], start: number, end: number): string {
  return segments
    .filter((seg) => seg.end > start && seg.start < end)
    .map((seg) => seg.text)
    .join('');
}

function firstSentence(text: string): string {
  const trimmed = text.replace(/\s+/g, '');
  const match = trimmed.match(/^.{4,28}?[。！？!?]/);
  return (match ? match[0] : trimmed.slice(0, 22)).replace(/[。！？!?]$/, '');
}

function scoreWindow(segments: SttSegment[], start: number, end: number): { score: number; reason: string; hook3s: string } {
  const text = textInRange(segments, start, end);
  const hook3s = firstSentence(textInRange(segments, start, start + 3) || text);
  let score = 42;
  const reasons: string[] = [];
  const hits = HOOK_WORDS.filter((word) => text.includes(word));
  if (hits.length) {
    score += Math.min(24, hits.length * 8);
    reasons.push(`口播里有「${hits.slice(0, 2).join('、')}」这类抓人说法`);
  }
  if (/[？?]/.test(text)) {
    score += 10;
    reasons.push('开头或中间抛出问题，适合做停留');
  }
  if (/\d/.test(text)) {
    score += 6;
    reasons.push('含具体数字，信息更具体');
  }
  if (/[！!]/.test(text)) {
    score += 5;
    reasons.push('语气明确，适合短视频节奏');
  }
  if (hook3s.length >= 6) {
    score += 12;
    reasons.push('前 3 秒已有完整钩子句');
  } else {
    reasons.push('前 3 秒信息偏少，建议发布前再补一句开场');
  }
  const duration = Math.max(1, end - start);
  const density = text.replace(/\s+/g, '').length / duration;
  score += clamp(Math.round(density * 1.6), 0, 14);
  if (density >= 3) reasons.push('单位时间信息密度较高');
  return {
    score: clamp(Math.round(score), 0, 100),
    reason: reasons.slice(0, 3).join('；') || '这段口播相对完整，适合单独成片',
    hook3s: hook3s || text.slice(0, 18) || '先看这三秒',
  };
}

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  const left = Math.max(a.start, b.start);
  const right = Math.min(a.end, b.end);
  const overlap = Math.max(0, right - left);
  const shorter = Math.max(0.1, Math.min(a.end - a.start, b.end - b.start));
  return overlap / shorter > 0.4;
}

function platformPacks(hook: string, transcript: string): Record<ClipPlatform, PlatformClipPack> {
  const core = hook.slice(0, 16) || '这段口播值得看完';
  const body = transcript.replace(/\s+/g, '').slice(0, 80);
  return {
    douyin: {
      title: `${core}，看完就懂`,
      topics: ['#口播切片', '#干货分享', '#短视频'],
      caption: `${core}。${body}`,
    },
    xhs: {
      title: `亲测整理：${core}`,
      topics: ['#经验分享', '#实用技巧', '#口播笔记'],
      caption: `把这段口播整理成笔记：${body}`,
    },
    weixin: {
      title: `${core}｜值得转给需要的人`,
      topics: ['#视频号', '#实用分享'],
      caption: `${core}。${body}`,
    },
    bilibili: {
      title: `【切片】${core}，把关键步骤一次讲清`,
      topics: ['#知识分享', '#口播切片', '#学习记录'],
      caption: `本段切片聚焦：${core}。${body}`,
    },
    kuaishou: {
      title: `注意看：${core}`,
      topics: ['#快手', '#实用口播', '#生活技巧'],
      caption: `${core}。${body}`,
    },
  };
}

function candidateWindows(segments: SttSegment[], duration: number): Array<{ start: number; end: number }> {
  const windows: Array<{ start: number; end: number }> = [];
  if (!segments.length) {
    const end = Math.max(duration, MIN_CLIP);
    windows.push({ start: 0, end: Math.min(end, MAX_CLIP) });
    return windows;
  }
  for (let i = 0; i < segments.length; i += 1) {
    const start = segments[i].start;
    let end = segments[i].end;
    let j = i;
    while (j + 1 < segments.length && end - start < TARGET_CLIP) {
      j += 1;
      end = segments[j].end;
    }
    if (end - start < MIN_CLIP) {
      end = Math.min(duration || end + MIN_CLIP, start + MIN_CLIP);
    }
    end = Math.min(end, start + MAX_CLIP, duration || end);
    if (end - start >= 6) windows.push({ start: round3(start), end: round3(end) });
  }
  if (duration >= MIN_CLIP * 2) {
    const step = Math.max(MIN_CLIP, Math.floor(duration / 4));
    for (let start = 0; start + MIN_CLIP <= duration; start += step) {
      windows.push({ start: round3(start), end: round3(Math.min(duration, start + TARGET_CLIP)) });
    }
  }
  return windows;
}

/** 基于字幕时间戳挑选 3–5 个互不严重重叠的高光片段。 */
export function pickHighlightClips(transcript: SttTranscript, videoDuration?: number): HighlightClip[] {
  const duration = Math.max(videoDuration || 0, transcript.duration || 0, transcript.segments.at(-1)?.end || 0);
  const scored = candidateWindows(transcript.segments, duration)
    .map((window) => {
      const judged = scoreWindow(transcript.segments, window.start, window.end);
      return { ...window, ...judged, transcript: textInRange(transcript.segments, window.start, window.end) };
    })
    .filter((item) => item.transcript || duration > 0)
    .sort((a, b) => b.score - a.score || a.start - b.start);

  const picked: typeof scored = [];
  for (const item of scored) {
    if (picked.some((other) => overlaps(item, other))) continue;
    picked.push(item);
    if (picked.length >= 5) break;
  }

  if (picked.length < 3 && duration >= 9) {
    picked.length = 0;
    const slice = duration / 3;
    for (let i = 0; i < 3; i += 1) {
      const start = round3(i * slice);
      const end = round3(i === 2 ? duration : (i + 1) * slice);
      const judged = scoreWindow(transcript.segments, start, end);
      picked.push({
        start,
        end,
        ...judged,
        transcript: textInRange(transcript.segments, start, end) || transcript.text.slice(0, 40),
      });
    }
  }

  return picked
    .sort((a, b) => a.start - b.start)
    .slice(0, 5)
    .map((item, index) => ({
      index,
      start: item.start,
      end: item.end,
      duration: round3(item.end - item.start),
      hook3s: item.hook3s,
      score: item.score,
      reason: item.reason,
      transcript: item.transcript,
      platforms: platformPacks(item.hook3s, item.transcript),
    }));
}

export function clipSrt(segments: SttSegment[], start: number, end: number): string {
  const lines: string[] = [];
  let index = 1;
  for (const seg of segments) {
    if (seg.end <= start || seg.start >= end) continue;
    const from = Math.max(0, seg.start - start);
    const to = Math.max(from + 0.2, Math.min(end, seg.end) - start);
    lines.push(String(index), `${formatSrt(from)} --> ${formatSrt(to)}`, seg.text, '');
    index += 1;
  }
  return lines.join('\n');
}

function formatSrt(seconds: number): string {
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const ms = Math.round((total - Math.floor(total)) * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}
