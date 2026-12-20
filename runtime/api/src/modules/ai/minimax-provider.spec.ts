import { buildMinimaxImageBody, buildMinimaxTtsBody, parseMinimaxImage, parseMinimaxTts, resolveMinimaxConfig, MinimaxError } from './minimax-provider';
import { estimateImageCost, estimateTtsCost } from './model-pricing';

describe('MiniMax 封面与朗读适配器', () => {
  it('没有密钥视为未开通；有密钥默认 MiniMax；可用 off 关闭', () => {
    expect(resolveMinimaxConfig({}).imageEnabled).toBe(false);
    const on = resolveMinimaxConfig({ MINIMAX_API_KEY: 'k' });
    expect(on.imageEnabled && on.ttsEnabled).toBe(true);
    expect(on.imageModel).toBe('image-01');
    expect(resolveMinimaxConfig({ MINIMAX_API_KEY: 'k', CN_TTS_PROVIDER: 'off' }).ttsEnabled).toBe(false);
  });
  it('国内优先 MINIMAX_CN_API_KEY，没有共用密钥也能开通封面和朗读', () => {
    const cn = resolveMinimaxConfig({ MARKET_REGION: 'cn', MINIMAX_CN_API_KEY: 'cn-key' });
    expect(cn.apiKey).toBe('cn-key');
    expect(cn.imageEnabled && cn.ttsEnabled).toBe(true);
    expect(resolveMinimaxConfig({ MARKET_REGION: 'cn', MINIMAX_CN_API_KEY: 'cn-key', MINIMAX_API_KEY: 'shared' }).apiKey).toBe('cn-key');
    expect(resolveMinimaxConfig({ MARKET_REGION: 'cn', MINIMAX_API_KEY: 'shared' }).apiKey).toBe('shared');
    expect(resolveMinimaxConfig({ MARKET_REGION: 'global', MINIMAX_CN_API_KEY: 'cn-key' }).imageEnabled).toBe(false);
  });
  it('请求体符合官方文档字段', () => {
    expect(buildMinimaxImageBody('image-01', '冬日花束', '720x1280')).toMatchObject({ model: 'image-01', aspect_ratio: '9:16', response_format: 'base64', n: 1 });
    expect(buildMinimaxTtsBody('speech-2.8-turbo', 'female-shaonv', '你好')).toMatchObject({ stream: false, output_format: 'hex', audio_setting: { format: 'mp3' } });
  });
  it('解析图片与音频；余额不足（1008）单独识别', () => {
    const png = Buffer.alloc(200, 1); png[0] = 0x89;
    expect(parseMinimaxImage({ base_resp: { status_code: 0 }, data: { image_base64: [png.toString('base64')] } }).mimeType).toBe('image/png');
    const t = parseMinimaxTts({ base_resp: { status_code: 0 }, data: { audio: 'ff'.repeat(100) }, extra_info: { usage_characters: 26, audio_length: 9900 } });
    expect(t.characters).toBe(26);
    try { parseMinimaxImage({ base_resp: { status_code: 1008 } }); throw new Error('no'); } catch (e) { expect((e as MinimaxError).insufficientBalance).toBe(true); }
  });
  it('单价来自官方价目：image-01 0.025 元/张，speech-2.8-turbo 2 元/万字符', () => {
    expect(estimateImageCost('image-01', 1)).toEqual({ cny: 0.025, known: true });
    expect(estimateTtsCost('speech-2.8-turbo', 10000)).toEqual({ cny: 2, known: true });
  });
});
