import { parseOpenRouterImage, resolveCnImageTestProvider, openRouterCostUsd, CN_IMAGE_TEST_DEFAULT_MODEL } from './cn-image-test-provider';

const png = Buffer.alloc(200, 7).toString('base64');

describe('国内版封面测试供应商（OpenRouter，默认关闭）', () => {
  it('不设开关时关闭，也不读取密钥', () => {
    const c = resolveCnImageTestProvider({ OPENROUTER_API_KEY: 'k-test' });
    expect(c.enabled).toBe(false);
    expect(c.apiKey).toBe('');
  });
  it('NODE_ENV=production 时即使打开开关也关闭', () => {
    const c = resolveCnImageTestProvider({ CN_IMAGE_TEST_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'k-test', NODE_ENV: 'production' });
    expect(c.enabled).toBe(false);
    expect(c.apiKey).toBe('');
  });
  it('测试环境打开开关且有密钥时启用，默认模型可被覆盖', () => {
    expect(resolveCnImageTestProvider({ CN_IMAGE_TEST_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'k-test', NODE_ENV: 'development' }))
      .toEqual({ enabled: true, apiKey: 'k-test', model: CN_IMAGE_TEST_DEFAULT_MODEL });
    expect(resolveCnImageTestProvider({ CN_IMAGE_TEST_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'k', CN_IMAGE_TEST_MODEL: 'x/y' }).model).toBe('x/y');
  });
  it('只接受 data: 的 png/jpeg/webp', () => {
    const ok = parseOpenRouterImage({ choices: [{ message: { images: [{ image_url: { url: `data:image/png;base64,${png}` } }] } }] });
    expect(ok.mimeType).toBe('image/png');
    expect(ok.buffer.length).toBe(200);
    expect(() => parseOpenRouterImage({ choices: [{ message: { images: [{ image_url: { url: 'https://evil.example/a.png' } }] } }] })).toThrow('未返回图片');
    expect(() => parseOpenRouterImage({ choices: [{ message: { content: '没有图' } }] })).toThrow('未返回图片');
  });
  it('费用只取回复里的 usage.cost，没有就是 null', () => {
    expect(openRouterCostUsd({ usage: { cost: 0.0021 } })).toBe(0.0021);
    expect(openRouterCostUsd({ usage: {} })).toBeNull();
  });
});
