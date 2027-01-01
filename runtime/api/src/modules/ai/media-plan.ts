import { spawnSync } from 'child_process';

/** MiniMax 预设音色编号，不是人名。旧配置 female-shaonv 仍可用。 */
export const TTS_VOICE_FEMALE = 'female-shaonv';
export const TTS_VOICE_MALE = 'male-qn-qingse';

export const TTS_VOICE_CHOICES = [
  { id: 'neutral-female', label: '中性女声' },
  { id: 'neutral-male', label: '中性男声' },
] as const;

export function resolveTtsVoiceId(env: Record<string, string | undefined>, requested?: string): string {
  const female = String(env.CN_TTS_VOICE_FEMALE || env.MINIMAX_TTS_VOICE || TTS_VOICE_FEMALE).trim() || TTS_VOICE_FEMALE;
  const male = String(env.CN_TTS_VOICE_MALE || TTS_VOICE_MALE).trim() || TTS_VOICE_MALE;
  const raw = String(requested ?? '').trim();
  if (raw === 'neutral-male' || raw === TTS_VOICE_MALE || raw === male) return male;
  if (!raw || raw === 'neutral-female' || raw === TTS_VOICE_FEMALE || raw === female) return female;
  return raw;
}

export const MINIMAX_ASR_ENDPOINT = 'https://api.minimaxi.com/v1/speech_to_text';
export const MINIMAX_ASR_MODEL = 'asr-1.0';

export function asrPlan(env: Record<string, string | undefined>) {
  const configured = Boolean(String(env.MINIMAX_CN_API_KEY || '').trim());
  if (!configured) {
    return {
      provider: 'browser',
      configured: false,
      model: MINIMAX_ASR_MODEL,
      endpoint: MINIMAX_ASR_ENDPOINT,
      message: '未配置 MiniMax 语音识别密钥，使用浏览器语音识别。',
    };
  }
  return {
    provider: 'minimax',
    configured: true,
    model: MINIMAX_ASR_MODEL,
    endpoint: MINIMAX_ASR_ENDPOINT,
    message: '已配置 MiniMax 语音识别（asr-1.0）。',
  };
}

export function ffmpegPresent(): boolean {
  try {
    const result = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return result.status === 0;
  } catch {
    return false;
  }
}

export function slideVideoPlan(env: Record<string, string | undefined>, hasFfmpeg = ffmpegPresent()) {
  const enabled = String(env.CN_SLIDE_VIDEO || '').trim() === 'on';
  if (!enabled || !hasFfmpeg) {
    return { available: false, charge: 'none' as const, message: '图文配音合成未启用，或本机没有 FFmpeg。可以先使用文案和朗读。' };
  }
  return { available: true, charge: 'none' as const, message: '可以用已有图片和朗读音频做轻量合成，不调用视频大模型。' };
}

export function aiClipPlan() {
  return {
    seconds: 5,
    charge: 'creation_points' as const,
    defaultModel: 'minimax-h3-lite',
    alternateModel: 'seedance-2.0-mini',
    available: true,
    digitalHuman: '企业定制版专属，尚未开通',
    message: 'MiniMax 短视频按秒数单独计费，最长 20 秒。未配置视频密钥时不能生成。',
  };
}

export function ttsProviderPlan(env: Record<string, string | undefined>) {
  const raw = String(env.CN_TTS_PROVIDER || 'minimax').trim().toLowerCase();
  const cosy = raw === 'cosyvoice' || raw === 'aliyun-cosyvoice';
  const cosyKey = Boolean(String(env.ALIYUN_COSYVOICE_API_KEY || '').trim());
  return {
    provider: cosy ? 'cosyvoice' : 'minimax',
    model: cosy ? 'cosyvoice' : 'speech-2.8-turbo',
    cosyvoiceConfigured: cosyKey,
    voices: TTS_VOICE_CHOICES,
    message: cosy && !cosyKey ? '待填入：阿里云 CosyVoice 密钥。未配置时不调用该服务。' : '',
  };
}
