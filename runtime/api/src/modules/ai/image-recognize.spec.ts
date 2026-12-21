import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import {
  decodeRecognizeImage,
  IMAGE_RECOGNIZE_MODERATION_BLOCKED,
  IMAGE_RECOGNIZE_MODERATION_UNREACHABLE,
  moderateRecognizeHint,
  moderateRecognizeRemote,
  recognizeImageWithQwen,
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
