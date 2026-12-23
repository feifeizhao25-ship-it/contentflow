import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import {
  buildMinimaxVisionBody,
  decodeRecognizeImage,
  IMAGE_RECOGNIZE_MODERATION_BLOCKED,
  IMAGE_RECOGNIZE_MODERATION_UNREACHABLE,
  MINIMAX_VISION_DEFAULT_MODEL,
  moderateRecognizeHint,
  moderateRecognizeRemote,
  recognizeImageWithMinimax,
  recognizeImageWithQwen,
  resolveMinimaxVisionConfig,
} from './image-recognize';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('图片识别前置校验', () => {
  it('接受真实 PNG，拒绝空内容和超限文件', () => {
    const decoded = decodeRecognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' });
    expect(decoded.mimeType).toBe('image/png');
    expect(() => decodeRecognizeImage({ imageBase64: '' })).toThrow('请先选择或拍摄一张图片');
    expect(() => decodeRecognizeImage({ imageBase64: Buffer.alloc(4 * 1024 * 1024 + 1).toString('base64') })).toThrow('图片需小于 4MB');
  });

  it('审核函数抛错视为不可达，违规说明直接拒绝', () => {
    expect(moderateRecognizeHint('桌面上的台灯').blocked).toBe(false);
    const blocked = moderateRecognizeHint('这张图教人刷单');
    expect(blocked.blocked).toBe(true);
    expect(blocked.message).toBe(IMAGE_RECOGNIZE_MODERATION_BLOCKED);
    const unreachable = moderateRecognizeHint('台灯', () => {
      throw new Error('moderation down');
    });
    expect(unreachable).toEqual({ blocked: true, unreachable: true, message: IMAGE_RECOGNIZE_MODERATION_UNREACHABLE });
    expect(evaluateDomesticContent('桌面上的台灯').level).not.toBe('violation');
  });

  it('远程审核失败或不可达时拒绝，不把失败当成通过', async () => {
    const image = decodeRecognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' });
    await expect(moderateRecognizeRemote(image, 'https://moderation.example/check', async () => {
      throw new Error('network');
    })).resolves.toEqual({ blocked: true, unreachable: true, message: IMAGE_RECOGNIZE_MODERATION_UNREACHABLE });
    await expect(moderateRecognizeRemote(image, 'https://moderation.example/check', async () => new Response('no', { status: 503 }))).resolves.toMatchObject({
      blocked: true,
      unreachable: true,
    });
    await expect(moderateRecognizeRemote(image, 'https://moderation.example/check', async () => new Response(JSON.stringify({ blocked: true }), { status: 200 }))).resolves.toMatchObject({
      blocked: true,
      message: IMAGE_RECOGNIZE_MODERATION_BLOCKED,
    });
  });

  it('模型失败时不编造识别结果', async () => {
    const image = decodeRecognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' });
    await expect(recognizeImageWithQwen({
      image,
      hint: '',
      apiKey: 'k',
      model: 'qwen-vl-plus',
      endpoint: 'https://example.invalid/chat',
      fetchImpl: async () => new Response('no', { status: 500 }),
    })).rejects.toThrow('图片识别服务暂不可用');
  });
});

describe('MiniMax 国内图片识别', () => {
  const image = decodeRecognizeImage({ imageBase64: PNG.toString('base64'), mimeType: 'image/png' });

  it('只有国内密钥就能开通，默认走 api.minimax.cn 与 MiniMax-M3.1-Flash', () => {
    const cfg = resolveMinimaxVisionConfig({ MINIMAX_CN_API_KEY: 'cn-key' });
    expect(cfg.enabled).toBe(true);
    expect(cfg.apiKey).toBe('cn-key');
    expect(cfg.endpoint).toBe('https://api.minimax.cn/v1/chat/completions');
    expect(cfg.model).toBe(MINIMAX_VISION_DEFAULT_MODEL);
    expect(resolveMinimaxVisionConfig({ MINIMAX_CN_API_KEY: 'cn-key', MINIMAX_API_KEY: 'shared' }).apiKey).toBe('cn-key');
    expect(resolveMinimaxVisionConfig({ MINIMAX_API_KEY: 'shared' }).apiKey).toBe('shared');
    expect(resolveMinimaxVisionConfig({}).enabled).toBe(false);
    expect(resolveMinimaxVisionConfig({
      MINIMAX_CN_API_KEY: 'cn-key',
      MINIMAX_VISION_API_BASE: 'https://vision.example.cn/',
      MINIMAX_VISION_MODEL: 'MiniMax-M4',
    })).toMatchObject({ endpoint: 'https://vision.example.cn/v1/chat/completions', model: 'MiniMax-M4' });
  });

  it('请求体使用 data URL 图片和中文结构化提示', () => {
    const body = buildMinimaxVisionBody({ image, hint: '桌上台灯', model: MINIMAX_VISION_DEFAULT_MODEL });
    expect(body.model).toBe('MiniMax-M3.1-Flash');
    expect(body.max_completion_tokens).toBe(2048);
    expect(body.reasoning_effort).toBe('low');
    const parts = body.messages[0].content;
    expect(parts[0]).toMatchObject({ type: 'image_url', image_url: { url: expect.stringMatching(/^data:image\/png;base64,/), detail: 'default' } });
    expect(parts[1].type).toBe('text');
    expect(String(parts[1].text)).toContain('请用简体中文识别这张图片');
    expect(String(parts[1].text)).toContain('桌上台灯');
  });

  it('模拟官方响应后返回中文摘要、主题和可见文字', async () => {
    const fetchImpl = jest.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({
      choices: [{ message: { content: '<think>先看画面</think>{"summary":"木质桌面上放着一盏白色台灯","topics":["桌面好物","台灯"],"visibleText":"阅读"}' } }],
      usage: { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160 },
      base_resp: { status_code: 0 },
    }), { status: 200 }));
    const result = await recognizeImageWithMinimax({
      image,
      hint: '',
      apiKey: 'cn-key',
      model: MINIMAX_VISION_DEFAULT_MODEL,
      endpoint: 'https://api.minimax.cn/v1/chat/completions',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.minimax.cn/v1/chat/completions');
    expect((init?.headers as { Authorization?: string } | undefined)?.Authorization).toBe('Bearer cn-key');
    const sent = JSON.parse(String(init?.body));
    expect(sent.messages[0].content[0].image_url.url.startsWith('data:image/png;base64,')).toBe(true);
    expect(result).toMatchObject({
      summary: '木质桌面上放着一盏白色台灯',
      topics: ['桌面好物', '台灯'],
      visibleText: '阅读',
      provider: 'minimax',
      model: 'MiniMax-M3.1-Flash',
      notice: '识别结果只根据这张图片整理，发布前请人工核对。',
    });
    expect(result.cost_amount).toBeGreaterThan(0);
  });

  it('上游失败时返回中文错误，不编造结果', async () => {
    await expect(recognizeImageWithMinimax({
      image,
      hint: '',
      apiKey: 'cn-key',
      model: MINIMAX_VISION_DEFAULT_MODEL,
      endpoint: 'https://api.minimax.cn/v1/chat/completions',
      fetchImpl: async () => new Response('no', { status: 500 }),
    })).rejects.toThrow('图片识别服务暂不可用');
  });
});
