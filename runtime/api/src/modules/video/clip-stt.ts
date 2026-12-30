export const MINIMAX_STT_ENDPOINT = 'https://api.minimaxi.com/v1/speech_to_text';
export const MINIMAX_STT_MODEL = 'asr-1.0';
export const STT_MAX_SECONDS = 500;
export const STT_MAX_BYTES = 50 * 1024 * 1024;
export const STT_MISSING_KEY_MESSAGE =
  '尚未配置国内语音转写密钥 MINIMAX_CN_API_KEY，无法识别长视频口播。请在服务器环境变量中填写后再试，本次不会发起转写请求。';

export interface SttSegment {
  id: number;
  start: number;
  end: number;
  speaker: string;
  text: string;
}

export interface SttTranscript {
  text: string;
  duration: number;
  segments: SttSegment[];
}

export function resolveSttApiKey(env: Record<string, string | undefined> = process.env): string {
  return String(env.MINIMAX_CN_API_KEY ?? '').trim();
}

function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function cleanText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/** 解析 MiniMax verbose_json 分段字幕；缺字段时尽量回退，不抛出英文异常给用户。 */
export function parseSttVerboseJson(payload: unknown): SttTranscript {
  const row = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const nested = row.data && typeof row.data === 'object' ? (row.data as Record<string, unknown>) : row;
  const rawSegments = Array.isArray(nested.segments) ? nested.segments : [];
  const segments: SttSegment[] = [];
  rawSegments.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const seg = item as Record<string, unknown>;
    const text = cleanText(seg.text);
    if (!text) return;
    const start = Math.max(0, asNumber(seg.start, asNumber(seg.start_time)));
    const end = Math.max(start, asNumber(seg.end, asNumber(seg.end_time, start)));
    segments.push({
      id: Number.isFinite(Number(seg.id)) ? Number(seg.id) : index,
      start,
      end,
      speaker: cleanText(seg.speaker) || 'S1',
      text,
    });
  });
  segments.sort((a, b) => a.start - b.start || a.end - b.end);
  const text = cleanText(nested.text) || segments.map((seg) => seg.text).join('');
  const duration = Math.max(
    asNumber(nested.duration),
    segments.length ? segments[segments.length - 1].end : 0,
  );
  return { text, duration, segments };
}

/** 解析 SRT 字幕，作为 verbose_json 之外的兜底。 */
export function parseSttSrt(raw: string): SttTranscript {
  const blocks = String(raw || '').replace(/\r/g, '').split(/\n\s*\n/);
  const segments: SttSegment[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    const timeLine = lines.find((line) => line.includes('-->'));
    if (!timeLine) continue;
    const [from, to] = timeLine.split('-->').map((part) => part.trim());
    const text = cleanText(lines.filter((line) => line !== timeLine && !/^\d+$/.test(line)).join(''));
    if (!text) continue;
    segments.push({
      id: segments.length,
      start: parseSrtTime(from),
      end: parseSrtTime(to),
      speaker: 'S1',
      text,
    });
  }
  return {
    text: segments.map((seg) => seg.text).join(''),
    duration: segments.length ? segments[segments.length - 1].end : 0,
    segments,
  };
}

function parseSrtTime(value: string): number {
  const match = String(value || '').trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
}

export function offsetTranscript(transcript: SttTranscript, offsetSeconds: number): SttTranscript {
  const offset = Math.max(0, offsetSeconds);
  return {
    text: transcript.text,
    duration: transcript.duration + offset,
    segments: transcript.segments.map((seg) => ({
      ...seg,
      start: seg.start + offset,
      end: seg.end + offset,
    })),
  };
}

export function mergeTranscripts(parts: SttTranscript[]): SttTranscript {
  const segments = parts.flatMap((part) => part.segments).sort((a, b) => a.start - b.start);
  return {
    text: parts.map((part) => part.text).filter(Boolean).join(''),
    duration: parts.reduce((max, part) => Math.max(max, part.duration), 0),
    segments: segments.map((seg, index) => ({ ...seg, id: index })),
  };
}

export interface TranscribeAudioOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  filename?: string;
  mimeType?: string;
}

export async function transcribeAudio(buffer: Buffer, opts: TranscribeAudioOptions = {}): Promise<SttTranscript> {
  const env = opts.env ?? process.env;
  const apiKey = resolveSttApiKey(env);
  if (!apiKey) {
    throw new Error(STT_MISSING_KEY_MESSAGE);
  }
  if (!buffer?.length) {
    throw new Error('没有可转写的口播音频');
  }
  if (buffer.length > STT_MAX_BYTES) {
    throw new Error('口播音频超过 50MB，请缩短后再试');
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const form = new FormData();
  form.append('model', MINIMAX_STT_MODEL);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_level', 'sentence');
  form.append('stream', 'false');
  const filename = opts.filename && /^[A-Za-z0-9._-]+$/.test(opts.filename) ? opts.filename : 'speech.wav';
  const mimeType = opts.mimeType || 'audio/wav';
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

  const response = await fetchImpl(MINIMAX_STT_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  const raw = await response.text();
  if (!response.ok) {
    throw new Error(sttHttpMessage(response.status));
  }
  let payload: unknown = raw;
  try {
    payload = JSON.parse(raw);
  } catch {
    if (raw.includes('-->')) return parseSttSrt(raw);
    throw new Error('语音转写结果无法解析，请稍后重试');
  }
  const parsed = parseSttVerboseJson(payload);
  if (!parsed.segments.length && !parsed.text) {
    throw new Error('语音转写没有识别出口播内容，请换一段人声更清晰的视频');
  }
  if (!parsed.segments.length && parsed.text) {
    parsed.segments.push({ id: 0, start: 0, end: Math.max(parsed.duration, 1), speaker: 'S1', text: parsed.text });
  }
  return parsed;
}

function sttHttpMessage(status: number): string {
  if (status === 401 || status === 403) return '语音转写密钥无效或没有权限，请检查 MINIMAX_CN_API_KEY';
  if (status === 413) return '口播音频超过 50MB，请缩短后再试';
  if (status === 429) return '语音转写请求过于频繁，请稍后再试';
  return '语音转写暂时失败，请稍后重试';
}
