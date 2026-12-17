import { asrPlan, resolveTtsVoiceId, slideVideoPlan, ttsProviderPlan } from './media-plan';

describe('配音、识别和图文合成的配置位', () => {
  it('旧音色 female-shaonv 仍映射到中性女声，男声可选', () => {
    expect(resolveTtsVoiceId({}, 'female-shaonv')).toBe('female-shaonv');
    expect(resolveTtsVoiceId({}, 'neutral-male')).toBe('male-qn-qingse');
    expect(resolveTtsVoiceId({ CN_TTS_VOICE_MALE: 'custom-male' }, 'neutral-male')).toBe('custom-male');
    expect(resolveTtsVoiceId({ CN_TTS_VOICE_FEMALE: 'custom-female' }, 'neutral-female')).toBe('custom-female');
    expect(resolveTtsVoiceId({ MINIMAX_TTS_VOICE: 'female-shaonv' })).toBe('female-shaonv');
  });

  it('没有百炼密钥时语音输入退回浏览器', () => {
    expect(asrPlan({}).provider).toBe('browser');
    expect(asrPlan({}).message).toContain('浏览器');
    expect(asrPlan({ DASHSCOPE_API_KEY: 'k' }).provider).toBe('aliyun');
    expect(asrPlan({ ALIYUN_BAILIAN_API_KEY: 'k' }).provider).toBe('aliyun');
  });

  it('CosyVoice 没密钥时只说明待填入，图文合成没打开时不要求 FFmpeg', () => {
    expect(ttsProviderPlan({ CN_TTS_PROVIDER: 'aliyun-cosyvoice' }).message).toContain('待填入');
    expect(slideVideoPlan({}, false).available).toBe(false);
    expect(slideVideoPlan({ CN_SLIDE_VIDEO: 'on' }, true).available).toBe(true);
  });
});
