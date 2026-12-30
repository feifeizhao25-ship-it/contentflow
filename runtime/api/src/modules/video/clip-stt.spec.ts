import {
  MINIMAX_STT_ENDPOINT,
  STT_MISSING_KEY_MESSAGE,
  mergeTranscripts,
  offsetTranscript,
  parseSttSrt,
  parseSttVerboseJson,
  transcribeAudio,
} from './clip-stt';

describe('MiniMax 语音转写解析', () => {
  it('解析 verbose_json 分段时间戳', () => {
    const parsed = parseSttVerboseJson({
      text: '为什么一定要先看这三秒。后面再讲步骤。',
      duration: 12.5,
      segments: [
        { id: 0, start: 0.1, end: 3.2, speaker: 'S1', text: '为什么一定要先看这三秒。' },
        { id: 1, start: 3.2, end: 8.0, speaker: 'S1', text: '后面再讲步骤。' },
      ],
    });
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[0].start).toBe(0.1);
    expect(parsed.segments[1].end).toBe(8);
    expect(parsed.duration).toBe(12.5);
  });

  it('解析 SRT 字幕', () => {
    const parsed = parseSttSrt('1\n00:00:00,100 --> 00:00:01,660\n先看这三秒\n\n2\n00:00:02,000 --> 00:00:06,100\n再讲关键步骤\n');
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[0].text).toContain('先看这三秒');
    expect(parsed.segments[1].start).toBeCloseTo(2);
  });

  it('未配置密钥时不发起真实请求', async () => {
    const fetchImpl = jest.fn();
    await expect(transcribeAudio(Buffer.from('wav'), { env: {}, fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects.toThrow(STT_MISSING_KEY_MESSAGE);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('配置密钥后只打国内转写地址，测试全程 mock', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        text: '注意这是关键步骤',
        duration: 4,
        segments: [{ id: 0, start: 0, end: 4, speaker: 'S1', text: '注意这是关键步骤' }],
      }),
    });
    const parsed = await transcribeAudio(Buffer.from('RIFF'), {
      env: { MINIMAX_CN_API_KEY: 'cn-key' },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(MINIMAX_STT_ENDPOINT);
    expect(parsed.segments[0].text).toContain('关键步骤');
  });

  it('分段转写会平移时间戳再合并', () => {
    const merged = mergeTranscripts([
      parseSttVerboseJson({ text: '前半', duration: 2, segments: [{ start: 0, end: 2, text: '前半' }] }),
      offsetTranscript(parseSttVerboseJson({ text: '后半', duration: 2, segments: [{ start: 0, end: 2, text: '后半' }] }), 500),
    ]);
    expect(merged.segments[1].start).toBe(500);
    expect(merged.duration).toBe(502);
  });
});
