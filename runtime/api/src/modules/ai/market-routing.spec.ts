import { readFileSync } from 'fs';
import { join } from 'path';
import {
  assertDomesticProviderConfigured,
  isDomesticMarket,
  OPENROUTER_CHAT_URL,
  resolveOpenRouterUrl,
  resolveTextProvider,
} from './market-routing';

/**
 * 这一组钉的是"国内栈不出境"这条边界。
 *
 * 原来的判断只有 `if (this.openRouterApiKey)`——只要环境里有这把 key，
 * 国内栈也会走 openrouter.ai，而 compose 当时确实给 api-cn 注入了它。
 * 把它从 compose 删掉是必要的，但不够：下一个人加回来就又出境了，
 * 而且不会有任何报错。所以两头都钉：**有 key 也不许走**，
 * 以及**境外市场不能被误伤**。
 */
describe('国内市场的模型供应商边界', () => {
  const offshoreDefaultModel = 'qwen/qwen3-30b-a3b-instruct-2507';

  it('国内路由不能打开 OpenRouter：源码把开关写成「非国内且有 key」，行为上有 key 也仍是 false', () => {
    const src = readFileSync(join(__dirname, 'market-routing.ts'), 'utf8');
    const fn = src.slice(
      src.indexOf('export function resolveTextProvider'),
      src.indexOf('export function assertDomesticProviderConfigured'),
    );
    expect(fn).toContain("const useOpenRouter = !domestic && choice === 'openrouter' && key.length > 0");
    expect(fn).not.toMatch(/useOpenRouter\s*=\s*true/);
    expect(fn).not.toMatch(/useOpenRouter:\s*true/);
    for (const marketRegion of ['cn', 'china', 'zh-cn']) {
      const decision = resolveTextProvider({
        marketRegion,
        openRouterApiKey: 'sk-or-should-stay-unused',
        offshoreDefaultModel,
        domesticDefaultModel: 'qwen-flash',
        requestedModel: 'qwen-flash',
      });
      expect(decision.useOpenRouter).toBe(false);
    }
  });

  it('国内市场即使配了 OPENROUTER_API_KEY 也不走聚合路由', () => {
    const decision = resolveTextProvider({
      marketRegion: 'cn',
      openRouterApiKey: 'sk-or-should-be-ignored',
      offshoreDefaultModel,
    });
    expect(decision.useOpenRouter).toBe(false);
    expect(decision.model).toBe('qwen-flash');
  });

  it.each(['cn', 'CN', ' Cn ', 'china', 'zh-CN'])('市场标识 %p 都算国内', (market) => {
    expect(isDomesticMarket(market)).toBe(true);
    expect(
      resolveTextProvider({ marketRegion: market, openRouterApiKey: 'k', offshoreDefaultModel })
        .useOpenRouter,
    ).toBe(false);
  });

  it('国际版默认 DeepSeek，即使配了境外密钥也不走聚合路由', () => {
    const decision = resolveTextProvider({
      marketRegion: 'global',
      openRouterApiKey: 'sk-or-real',
      offshoreDefaultModel,
    });
    expect(decision.useOpenRouter).toBe(false);
    expect(decision.model).toBe('deepseek-chat');
  });

  it('INTL_TEXT_PROVIDER=openrouter 且有密钥时才走聚合路由', () => {
    const decision = resolveTextProvider({
      marketRegion: 'global',
      openRouterApiKey: 'sk-or-real',
      intlTextProvider: 'openrouter',
      offshoreDefaultModel,
    });
    expect(decision.useOpenRouter).toBe(true);
    expect(decision.model).toBe(offshoreDefaultModel);
  });

  it('国际版没有境外密钥时仍是 deepseek-chat', () => {
    const decision = resolveTextProvider({
      marketRegion: 'global',
      openRouterApiKey: '',
      offshoreDefaultModel,
    });
    expect(decision.useOpenRouter).toBe(false);
    expect(decision.model).toBe('deepseek-chat');
  });

  it('国内市场拒绝聚合路由风格的模型标识', () => {
    // DashScope / DeepSeek 的端点不认识 "厂商/模型" 这种命名，
    // 发出去必然 400。与其让用户看到一个含糊的上游错误，不如在这里说清楚。
    expect(() =>
      resolveTextProvider({
        marketRegion: 'cn',
        openRouterApiKey: '',
        requestedModel: 'deepseek/deepseek-v3.2',
        offshoreDefaultModel,
      }),
    ).toThrow('聚合路由风格的模型标识');
  });

  it('国内市场接受境内供应商自己的模型名', () => {
    const decision = resolveTextProvider({
      marketRegion: 'cn',
      openRouterApiKey: '',
      requestedModel: 'deepseek-chat',
      offshoreDefaultModel,
    });
    expect(decision.useOpenRouter).toBe(false);
    expect(decision.model).toBe('deepseek-chat');
  });

  it('显式切到 openrouter 后仍可使用带斜杠的模型标识', () => {
    const decision = resolveTextProvider({
      marketRegion: 'global',
      openRouterApiKey: 'k',
      intlTextProvider: 'openrouter',
      requestedModel: 'google/gemini-2.5-flash-lite',
      offshoreDefaultModel,
    });
    expect(decision.useOpenRouter).toBe(true);
    expect(decision.model).toBe('google/gemini-2.5-flash-lite');
  });
});

describe('国内栈必须有境内供应商凭据', () => {
  it('两把都没有就在启动阶段拒绝', () => {
    expect(() =>
      assertDomesticProviderConfigured({ marketRegion: 'cn', qwenApiKey: '', deepseekApiKey: '' }),
    ).toThrow('DASHSCOPE_API_KEY 或 DEEPSEEK_API_KEY');
  });

  it.each([
    ['qwen', { qwenApiKey: 'k', deepseekApiKey: '' }],
    ['deepseek', { qwenApiKey: '', deepseekApiKey: 'k' }],
  ])('有 %s 一把就够', (_name, keys) => {
    expect(() =>
      assertDomesticProviderConfigured({ marketRegion: 'cn', ...keys }),
    ).not.toThrow();
  });

  it('非生产环境的本地文本桩可以代替供应商密钥', () => {
    expect(() =>
      assertDomesticProviderConfigured({ marketRegion: 'cn', qwenApiKey: '', deepseekApiKey: '', localStub: true }),
    ).not.toThrow();
    expect(() =>
      assertDomesticProviderConfigured({ marketRegion: 'cn', qwenApiKey: '', deepseekApiKey: '', localStub: false }),
    ).toThrow('DASHSCOPE_API_KEY 或 DEEPSEEK_API_KEY');
  });

  it('境外市场不做这项检查', () => {
    expect(() =>
      assertDomesticProviderConfigured({
        marketRegion: 'global',
        qwenApiKey: '',
        deepseekApiKey: '',
      }),
    ).not.toThrow();
  });
});

describe('境外文本供应商地址可配置（测试环境可指向本地假供应商）', () => {
  it('不配置时就是 OpenRouter 的默认地址', () => {
    expect(resolveOpenRouterUrl({})).toBe(OPENROUTER_CHAT_URL);
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: '  ' })).toBe(OPENROUTER_CHAT_URL);
  });

  it('测试环境接受本地 http 地址，并补全 /chat/completions', () => {
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'http://127.0.0.1:9790/v1', NODE_ENV: 'test' })).toBe('http://127.0.0.1:9790/v1/chat/completions');
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'http://127.0.0.1:9790/v1/', NODE_ENV: 'development' })).toBe('http://127.0.0.1:9790/v1/chat/completions');
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'http://127.0.0.1:9790/v1/chat/completions' })).toBe('http://127.0.0.1:9790/v1/chat/completions');
  });

  it('生产环境只接受 https，其它回到默认地址', () => {
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'http://127.0.0.1:9790/v1', NODE_ENV: 'production' })).toBe(OPENROUTER_CHAT_URL);
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'https://gateway.example.com/v1', NODE_ENV: 'production' })).toBe('https://gateway.example.com/v1/chat/completions');
  });

  it('写错的地址和非 http(s) 协议回到默认地址', () => {
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'not a url' })).toBe(OPENROUTER_CHAT_URL);
    expect(resolveOpenRouterUrl({ OPENROUTER_BASE_URL: 'file:///etc/passwd' })).toBe(OPENROUTER_CHAT_URL);
  });

  it('国内市场仍然不走聚合路由，不论地址配成什么', () => {
    const d = resolveTextProvider({ marketRegion: 'cn', openRouterApiKey: 'k', offshoreDefaultModel: 'x/y' });
    expect(d.useOpenRouter).toBe(false);
  });
});
