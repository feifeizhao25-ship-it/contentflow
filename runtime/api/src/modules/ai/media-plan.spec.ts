import { asrPlan, resolveTtsVoiceId, slideVideoPlan, ttsProviderPlan } from './media-plan';

describe('配音、识别和图文合成的配置位', () => {
  it('旧音色 female-shaonv 仍映射到中性女声，男声可选', () => {
    expect(resolveTtsVoiceId({}, 'female-shaonv')).toBe('female-shaonv');
    expect(resolveTtsVoiceId({}, 'neutral-male')).toBe('male-qn-qingse');
    expect(resolveTtsVoiceId({ CN_TTS_VOICE_MALE: 'custom-male' }, 'neutral-male')).toBe('custom-male');
    expect(resolveTtsVoiceId({ CN_TTS_VOICE_FEMALE: 'custom-female' }, 'neutral-female')).toBe('custom-female');
    expect(resolveTtsVoiceId({ MINIMAX_TTS_VOICE: 'female-shaonv' })).toBe('female-shaonv');
  });

  it('默认使用 MiniMax asr-1.0（MINIMAX_CN_API_KEY），未配置密钥时退回浏览器', () => {
    const unconfigured = asrPlan({});
    expect(unconfigured.provider).toBe('browser');
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.model).toBe('asr-1.0');
    expect(unconfigured.endpoint).toBe('https://api.minimaxi.com/v1/speech_to_text');
    expect(unconfigured.message).toContain('浏览器');
    expect(unconfigured.message).not.toContain('阿里云百炼');

    const configured = asrPlan({ MINIMAX_CN_API_KEY: 'k' });
    expect(configured.provider).toBe('minimax');
    expect(configured.configured).toBe(true);
    expect(configured.model).toBe('asr-1.0');
    expect(configured.endpoint).toBe('https://api.minimaxi.com/v1/speech_to_text');
  });

  it('CosyVoice 没密钥时只说明待填入，图文合成没打开时不要求 FFmpeg', () => {
    expect(ttsProviderPlan({ CN_TTS_PROVIDER: 'aliyun-cosyvoice' }).message).toContain('待填入');
    expect(slideVideoPlan({}, false).available).toBe(false);
    expect(slideVideoPlan({ CN_SLIDE_VIDEO: 'on' }, true).available).toBe(true);
  });
});
