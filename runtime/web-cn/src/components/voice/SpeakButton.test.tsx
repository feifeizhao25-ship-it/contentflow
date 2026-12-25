import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpeakButton, stopSpeech } from '@/components/voice/VoiceControls';
import { resetCloudTtsEntitlementCache, voiceLabelsZh } from '@/lib/voice-speech';

type FetchResult = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
  json(): Promise<unknown>;
  text(): Promise<string>;
};

function jsonResponse(body: unknown, status = 200): FetchResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (name === 'content-type' ? 'application/json' : null) },
    arrayBuffer: async () => new ArrayBuffer(0),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function audioResponse(): FetchResult {
  return {
    ok: true,
    status: 200,
    headers: { get: (name) => (name === 'content-type' ? 'audio/mpeg' : null) },
    arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    json: async () => ({}),
    text: async () => '',
  };
}

describe('朗读按钮按套餐分流', () => {
  const speak = jest.fn();
  const cancel = jest.fn();
  const play = jest.fn(async () => undefined);
  let fetchMock: jest.Mock;

  beforeEach(() => {
    resetCloudTtsEntitlementCache();
    act(() => {
      stopSpeech();
    });
    speak.mockReset();
    cancel.mockReset();
    play.mockReset();
    play.mockResolvedValue(undefined);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak,
        cancel,
        getVoices: () => [{ lang: 'zh-CN', name: 'Tingting' }],
        addEventListener: jest.fn(),
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    };
    URL.createObjectURL = jest.fn(() => 'blob:tts');
    URL.revokeObjectURL = jest.fn();
    (window as unknown as { Audio: unknown }).Audio = class {
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = play;
      pause = jest.fn();
    };
  });

  afterEach(() => {
    act(() => {
      stopSpeech();
    });
    resetCloudTtsEntitlementCache();
  });

  function mockPlan(plan: 'free' | 'pro', tts: FetchResult | 'skip' = 'skip') {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/billing/subscription')) {
        return jsonResponse({
          plan,
          limits: { max_tts_chars_monthly: plan === 'free' ? 0 : 60000 },
        });
      }
      if (String(url).includes('/ai/tts')) {
        if (tts === 'skip') throw new Error('免费版不应请求云端朗读');
        return tts;
      }
      throw new Error(`unexpected ${url}`);
    });
  }

  it('免费版点击朗读不请求云端接口，改用浏览器中文语音', async () => {
    mockPlan('free');
    render(<SpeakButton compact text="台灯怎么选" />);
    fireEvent.click(screen.getByRole('button', { name: '朗读' }));
    await waitFor(() => expect(speak).toHaveBeenCalled());
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes('/billing/subscription'))).toBe(true);
    expect(urls.some((url) => url.includes('/ai/tts'))).toBe(false);
    const utterance = speak.mock.calls[0][0] as { lang: string; rate: number; pitch: number; text: string };
    expect(utterance.lang).toBe('zh-CN');
    expect(utterance.rate).toBe(1);
    expect(utterance.pitch).toBe(1);
    expect(utterance.text).toContain('台灯怎么选');
  });

  it('专业版优先请求云端朗读并播放返回的音频', async () => {
    mockPlan('pro', audioResponse());
    render(<SpeakButton compact text="专业版正文" />);
    fireEvent.click(screen.getByRole('button', { name: '朗读' }));
    await waitFor(() => expect(play).toHaveBeenCalled());
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes('/ai/tts'))).toBe(true);
    expect(speak).not.toHaveBeenCalled();
  });

  it('专业版云端失败时降级到浏览器朗读并给出中文说明', async () => {
    mockPlan('pro', jsonResponse({ error: { message: '朗读服务未开通：管理员还没有配置语音服务密钥。' } }, 503));
    render(<SpeakButton compact text="需要降级的正文" />);
    fireEvent.click(screen.getByRole('button', { name: '朗读' }));
    await waitFor(() => expect(speak).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveTextContent(voiceLabelsZh.browserFallback);
  });

  it('再次点击会停止朗读', async () => {
    mockPlan('free');
    render(<SpeakButton compact text="可以停止的正文" />);
    fireEvent.click(screen.getByRole('button', { name: '朗读' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '停止朗读' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '停止朗读' }));
    expect(cancel).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '朗读' })).toBeInTheDocument();
  });

  it('组件卸载时停止浏览器朗读', async () => {
    mockPlan('free');
    const view = render(<SpeakButton compact text="离开页面就停" />);
    fireEvent.click(screen.getByRole('button', { name: '朗读' }));
    await waitFor(() => expect(speak).toHaveBeenCalled());
    cancel.mockClear();
    view.unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it('浏览器不支持朗读时给出中文提示', async () => {
    mockPlan('free');
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
    render(<SpeakButton compact text="没有语音引擎" />);
    fireEvent.click(screen.getByRole('button', { name: '朗读' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(voiceLabelsZh.browserUnsupported));
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes('/ai/tts'))).toBe(false);
  });

  it('紧凑朗读按钮的朗读和停止标签保持单行且不使用固定方块宽度', async () => {
    mockPlan('free');
    render(<SpeakButton compact text="单行标签" />);
    const idle = screen.getByRole('button', { name: '朗读' });
    expect(idle.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(idle.className).toMatch(/\bw-auto\b/);
    expect(idle.className).toMatch(/\bshrink-0\b/);
    expect(idle.className).not.toMatch(/(?:^|\s)w-12(?:\s|$)/);
    expect(idle.className).not.toMatch(/\bmd:w-8\b/);
    const idleLabel = idle.querySelector('span');
    expect(idleLabel).toHaveTextContent('朗读');
    expect(idleLabel).toHaveClass('whitespace-nowrap');

    fireEvent.click(idle);
    await waitFor(() => expect(screen.getByRole('button', { name: '停止朗读' })).toBeInTheDocument());
    const stop = screen.getByRole('button', { name: '停止朗读' });
    expect(stop.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(stop.className).toMatch(/\bw-auto\b/);
    const stopLabel = stop.querySelector('span');
    expect(stopLabel).toHaveTextContent('停止');
    expect(stopLabel).toHaveClass('whitespace-nowrap');
  });
});
