import { apiErrorText } from './api-error';

/**
 * 国内版朗读不请求 openai、azure、elevenlabs。
 * 选哪家境内语音服务、要不要付费，见 docs/grok_review_20261124/语音服务草稿.md，默认不接。
 * 没接时按钮说明「朗读服务未开通」，不再改口说设备没有中文语音。
 * 麦克风仍只用浏览器语音识别。
 *
 * 送入语音合成的文字会去掉法定 AI 显式标识和常见 Markdown。
 * 界面展示、复制和导出仍使用原文，不在这里改存储内容。
 */

/** 这些地址是境外通道。国内界面即使传入也不会请求。 */
export const FOREIGN_TTS_BLOCKED = [
  '/api/ai/tts/openai',
  '/api/ai/tts/azure',
  '/api/ai/tts/elevenlabs',
] as const;

/** 境内朗读走 API 的 MiniMax 语音合成（主人 2026-12-12 决定）。未配置密钥时接口返回 503「朗读服务未开通」，界面落到浏览器语音或提示。 */
export const CN_TTS_ROUTES = ['/api/v1/ai/tts'] as const;

export const TTS_VOICE_OPTIONS = [
  { id: 'neutral-female', label: '中性女声' },
  { id: 'neutral-male', label: '中性男声' },
] as const;

export type TtsVoiceId = (typeof TTS_VOICE_OPTIONS)[number]['id'];

export const voiceLabelsZh = {
  mic: '语音输入',
  listening: '正在听，再点停止',
  speak: '朗读',
  stop: '停止朗读',
  unsupported: '当前浏览器不能使用语音',
  denied: '需要允许麦克风后才能语音输入',
  noChineseVoice: '这台设备或浏览器没有可用的中文语音，暂时不能朗读。',
  notOpened: '朗读服务未开通。',
  browserFallback: '云端朗读暂不可用，已改用浏览器中文语音。',
  micUnsupported: '当前浏览器不支持语音识别，麦克风已停用。',
  micNetwork: '当前网络无法使用浏览器语音识别，麦克风已停用。没有改用其他付费语音服务。',
  micServiceBlocked: '浏览器不允许使用语音识别服务，麦克风已停用。',
  micNotAllowed: '浏览器没有获得麦克风权限，语音输入已停用。',
  nothingToRead: '去掉标识和格式符号后没有可朗读的文字。',
};

export type SpeechPlan =
  | { source: 'tts-route'; route: string; audio: ArrayBuffer; contentType: string }
  | { source: 'browser' }
  | { source: 'unavailable'; message?: string };

type FetchLike = (url: string, init: RequestInit) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
  text?: () => Promise<string>;
}>;

async function apiErrorMessage(response: { text?: () => Promise<string> }): Promise<string> {
  if (!response.text) return '';
  try {
    return apiErrorText(JSON.parse(await response.text())) || '';
  } catch {
    return '';
  }
}

/** 把识别结果接在已有文字后面，不覆盖已经写好的内容。 */
export function joinVoiceText(base: string, spoken: string): string {
  const extra = spoken.trim();
  if (!extra) return base;
  if (!base.trim()) return extra;
  return `${base.trimEnd()} ${extra}`;
}

/** 只去掉开头和结尾的法定显式标识，正文里引用这句时保留。 */
export function stripExplicitAiLabel(text: string): string {
  let out = text.trim();
  let previous = '';
  while (out !== previous) {
    previous = out;
    out = out.replace(/^【\s*本内容由\s*AI\s*生成\s*】\s*/, '').replace(/\s*【\s*本内容由\s*AI\s*生成\s*】\s*$/, '').trim();
  }
  return out;
}

/**
 * 朗读前清理。不修改调用方持有的原文。
 * Markdown 链接保留可见文字；#、*、反引号不再读出来。
 */
export function prepareSpeechText(text: string): string {
  let out = stripExplicitAiLabel(text);
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  out = out.replace(/```[\w-]*\n?([\s\S]*?)```/g, '$1');
  out = out.replace(/`([^`]*)`/g, '$1');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1');
  out = out.replace(/__([^_]+)__/g, '$1');
  out = out.replace(/(^|[\s])\*([^*\n]+)\*(?=[\s]|$)/g, '$1$2');
  out = out.replace(/^#{1,6}\s*/gm, '');
  out = out.replace(/[*#`]/g, '');
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}

export function hasChineseVoice(voices: Array<{ lang?: string; name?: string }>): boolean {
  return voices.some((voice) => {
    const lang = (voice.lang || '').toLowerCase().replace(/_/g, '-');
    if (lang === 'zh' || lang.startsWith('zh-') || lang.startsWith('cmn')) return true;
    const name = voice.name || '';
    return /中文|普通话|粤语/.test(name) || /chinese/i.test(name);
  });
}

/** 浏览器不支持，或国内网络/权限类错误：调用方应停用麦克风。其他错误返回 null，不因此关掉按钮。 */
export function micRestrictionMessage(error: string | null | undefined): string | null {
  switch ((error || '').trim()) {
    case 'unsupported':
      return voiceLabelsZh.micUnsupported;
    case 'network':
      return voiceLabelsZh.micNetwork;
    case 'service-not-allowed':
      return voiceLabelsZh.micServiceBlocked;
    case 'not-allowed':
      return voiceLabelsZh.micNotAllowed;
    default:
      return null;
  }
}

export async function resolveSpeechSource(options: {
  text: string;
  language: string;
  routes: readonly string[];
  fetchImpl: FetchLike;
  browserAvailable: boolean;
  voice?: TtsVoiceId;
}): Promise<SpeechPlan> {
  const text = prepareSpeechText(options.text);
  if (!text) return { source: 'unavailable' };
  const voice = options.voice === 'neutral-male' ? 'neutral-male' : 'neutral-female';
  for (const route of options.routes) {
    if ((FOREIGN_TTS_BLOCKED as readonly string[]).includes(route)) continue;
    try {
      const response = await options.fetchImpl(route, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, language: options.language, voice }),
      });
      const type = response.headers.get('content-type') || '';
      if (response.ok && type.startsWith('audio/')) {
        return { source: 'tts-route', route, audio: await response.arrayBuffer(), contentType: type };
      }
      const message = await apiErrorMessage(response);
      if (/不含 AI 图片与朗读|当前版本暂不支持语音朗读|套餐不含/.test(message)) {
        return { source: 'unavailable', message: '当前版本暂不支持语音朗读，升级 VIP 即可使用' };
      }
      if (/额度已用完|朗读字数/.test(message)) {
        return { source: 'unavailable', message: /免费/.test(message) ? '当前版本暂不支持语音朗读，升级 VIP 即可使用' : message };
      }
    } catch {
      // 下一条路由，最后才落到浏览器。
    }
  }
  return options.browserAvailable ? { source: 'browser' } : { source: 'unavailable' };
}
