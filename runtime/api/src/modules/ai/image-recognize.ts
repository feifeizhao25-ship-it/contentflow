import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { estimateTextCost } from './model-pricing';

export const IMAGE_RECOGNIZE_MAX_BYTES = 4 * 1024 * 1024;
export const QWEN_VL_DEFAULT_MODEL = 'qwen-vl-plus';
export const IMAGE_RECOGNIZE_UNAVAILABLE = '图片识别尚未开通，请稍后再试或改用文字描述';
export const IMAGE_RECOGNIZE_MODERATION_BLOCKED = '这张图片没有通过内容审核，未调用识别模型。';
export const IMAGE_RECOGNIZE_MODERATION_UNREACHABLE = '内容审核暂时不可用，未调用识别模型。';
export const IMAGE_RECOGNIZE_GLOBAL_ONLY = '图片识别仅国内版提供';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface RecognizeImageInput {
  imageBase64?: unknown;
  mimeType?: unknown;
  hint?: unknown;
}

export interface DecodedRecognizeImage {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface RecognizeImageResult {
  summary: string;
  topics: string[];
  visibleText: string;
  notice: string;
  model: string;
  provider: string;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  cost_amount: number | null;
}

function sniffMime(buffer: Buffer): DecodedRecognizeImage['mimeType'] | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export function decodeRecognizeImage(input: RecognizeImageInput): DecodedRecognizeImage {
  const raw = String(input.imageBase64 ?? '').trim();
  if (!raw) throw Object.assign(new Error('请先选择或拍摄一张图片'), { status: 400 });
  const comma = raw.indexOf(',');
  const payload = raw.startsWith('data:') && comma >= 0 ? raw.slice(comma + 1) : raw;
  let buffer: Buffer;
  try {
    buffer = Buffer.from(payload, 'base64');
  } catch {
    throw Object.assign(new Error('图片内容无法读取，请换一张再试'), { status: 400 });
  }
  if (!buffer.length) throw Object.assign(new Error('图片内容无法读取，请换一张再试'), { status: 400 });
  if (buffer.length > IMAGE_RECOGNIZE_MAX_BYTES) {
    throw Object.assign(new Error('图片需小于 4MB，请压缩后再识别'), { status: 400 });
  }
  const sniffed = sniffMime(buffer);
  if (!sniffed) throw Object.assign(new Error('只支持常见静态图片，请换一张再试'), { status: 400 });
  const claimed = String(input.mimeType ?? '').trim().toLowerCase();
  if (claimed && claimed !== sniffed && !(claimed === 'image/jpg' && sniffed === 'image/jpeg')) {
    throw Object.assign(new Error('图片格式与内容不一致，请换一张再试'), { status: 400 });
  }
  if (claimed && !ALLOWED_MIME.has(claimed) && claimed !== 'image/jpg') {
    throw Object.assign(new Error('只支持常见静态图片，请换一张再试'), { status: 400 });
  }
  return { buffer, mimeType: sniffed };
}

export function moderateRecognizeHint(
  hint: string,
  evaluate: typeof evaluateDomesticContent = evaluateDomesticContent,
): { blocked: boolean; unreachable: boolean; message: string } {
  try {
    const judged = evaluate(hint.trim() || '图片识别');
    if (judged.level === 'violation') {
      return { blocked: true, unreachable: false, message: IMAGE_RECOGNIZE_MODERATION_BLOCKED };
    }
    return { blocked: false, unreachable: false, message: '' };
  } catch {
    return { blocked: true, unreachable: true, message: IMAGE_RECOGNIZE_MODERATION_UNREACHABLE };
  }
}

export async function moderateRecognizeRemote(
  image: DecodedRecognizeImage,
  endpoint: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ blocked: boolean; unreachable: boolean; message: string }> {
  const url = endpoint.trim();
  if (!url) return { blocked: false, unreachable: false, message: '' };
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mimeType: image.mimeType, imageBase64: image.buffer.toString('base64') }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return { blocked: true, unreachable: true, message: IMAGE_RECOGNIZE_MODERATION_UNREACHABLE };
    }
    const body = await response.json() as { blocked?: unknown; pass?: unknown };
    if (body?.blocked === true || body?.pass === false) {
      return { blocked: true, unreachable: false, message: IMAGE_RECOGNIZE_MODERATION_BLOCKED };
    }
    return { blocked: false, unreachable: false, message: '' };
  } catch {
    return { blocked: true, unreachable: true, message: IMAGE_RECOGNIZE_MODERATION_UNREACHABLE };
  }
}

function parseRecognizePayload(content: string): { summary: string; topics: string[]; visibleText: string } {
  const text = String(content ?? '').trim();
  try {
    const json = JSON.parse(text.replace(/^```json\s*|\s*```$/g, ''));
    const summary = String(json.summary ?? json.描述 ?? '').trim();
    const visibleText = String(json.visibleText ?? json.文字 ?? '').trim();
    const topics = Array.isArray(json.topics ?? json.主题)
      ? (json.topics ?? json.主题).map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 5)
      : [];
    if (summary) return { summary, topics, visibleText };
  } catch {
    // 模型没按 JSON 返回时，把正文当作描述，不编造主题。
  }
  return { summary: text.slice(0, 800), topics: [], visibleText: '' };
}

export async function recognizeImageWithQwen(opts: {
  image: DecodedRecognizeImage;
  hint: string;
  apiKey: string;
  model: string;
  endpoint: string;
  fetchImpl?: typeof fetch;
}): Promise<RecognizeImageResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const prompt = [
    '请用简体中文识别这张图片，只描述看得见的内容，不要编造看不见的情节。',
    '只输出 JSON：{"summary":"一段描述","topics":["可写的主题"],"visibleText":"图中文字，没有就空字符串"}。',
    opts.hint.trim() ? `用户补充说明：${opts.hint.trim().slice(0, 200)}` : '',
  ].filter(Boolean).join('\n');
  const response = await fetchImpl(opts.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model,
      messages: [{
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:${opts.image.mimeType};base64,${opts.image.buffer.toString('base64')}` } },
          { type: 'text', text: prompt },
        ],
      }],
      max_tokens: 800,
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    throw Object.assign(new Error('图片识别服务暂不可用，请稍后再试'), { status: 503 });
  }
  const json = await response.json() as {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const content = json.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : Array.isArray(content)
    ? content.map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : '')).join('')
    : '';
  if (!text.trim()) throw Object.assign(new Error('图片识别没有返回可用结果，请换一张再试'), { status: 502 });
  const parsed = parseRecognizePayload(text);
  const usage = {
    prompt_tokens: Number(json.usage?.prompt_tokens) || 0,
    completion_tokens: Number(json.usage?.completion_tokens) || 0,
    total_tokens: Number(json.usage?.total_tokens) || 0,
  };
  const cost = estimateTextCost(opts.model, usage.prompt_tokens, usage.completion_tokens);
  return {
    ...parsed,
    notice: '识别结果只根据这张图片整理，发布前请人工核对。',
    model: opts.model,
    provider: 'qwen',
    usage,
    cost_amount: cost.cny,
  };
}

export function localStubRecognizeResult(): RecognizeImageResult {
  return {
    summary: '本地联调：画面中是一张示例图片，未调用识别模型。',
    topics: ['示例图片说明'],
    visibleText: '',
    notice: '当前为本地联调结果，没有调用识别模型。',
    model: 'local-stub',
    provider: 'local',
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    cost_amount: 0,
  };
}
