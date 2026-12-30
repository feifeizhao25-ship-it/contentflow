import { HttpException } from '@nestjs/common';
import { fixture } from '../../common/provenance/test-fixtures';
import { ClipController } from './clip.controller';
import { MemoryClipStore } from './clip-store';
import { ClipService } from './clip.service';
import { STT_MISSING_KEY_MESSAGE } from './clip-stt';

function setup(env: Record<string, string | undefined> = { MINIMAX_CN_API_KEY: 'cn-key' }) {
  const store = new MemoryClipStore();
  const service = new ClipService(store, undefined, {
    env,
    ffmpegPresent: () => true,
    persistImpl: async () => ({ url: '/api/v1/video/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.mp4', bytes: 12, mimeType: 'video/mp4', storage: 'local' }),
    probeDurationImpl: async () => 36,
    extractAudioImpl: async () => Buffer.from('wav'),
    transcribeImpl: async () => ({
      text: '为什么一定要先看这三秒。今天用三步讲清楚。先准备材料再操作。最后检查结果。记住这个关键细节。',
      duration: 36,
      segments: [
        { id: 0, start: 0, end: 8, speaker: 'S1', text: '为什么一定要先看这三秒。' },
        { id: 1, start: 8, end: 18, speaker: 'S1', text: '今天用三步讲清楚。' },
        { id: 2, start: 18, end: 28, speaker: 'S1', text: '先准备材料再操作。' },
        { id: 3, start: 28, end: 36, speaker: 'S1', text: '最后检查结果。记住这个关键细节。' },
      ],
    }),
    renderImpl: async () => fixture('video/mp4'),
  });
  return { store, service, controller: new ClipController(service) };
}

describe('智能切片接口', () => {
  it('未配置密钥时返回清晰中文提示', async () => {
    const service = new ClipService(new MemoryClipStore(), undefined, { env: {}, ffmpegPresent: () => true });
    const controller = new ClipController(service);
    try {
      await controller.create({ user: { tenantId: 't', sub: 'u' } }, { contentBase64: fixture('video/mp4').toString('base64') });
      throw new Error('应当拒绝');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect(JSON.stringify((error as HttpException).getResponse())).toContain(STT_MISSING_KEY_MESSAGE);
    }
  });

  it('上传视频后能查到高光片段，并转入五平台草稿', async () => {
    const { service, controller, store } = setup();
    const created = await service.create('t', 'u', {
      fileBuffer: fixture('video/mp4'),
      name: '口播长视频.mp4',
      cropMode: 'safe',
    }, { wait: true });
    expect(created.status).toBe('completed');
    expect(created.highlights.length).toBeGreaterThanOrEqual(3);
    expect(created.transcript?.segments.length).toBeGreaterThan(0);
    const listed = await controller.list({ user: { tenantId: 't', sub: 'u' } });
    expect(listed.jobs).toHaveLength(1);
    const detail = await controller.detail({ user: { tenantId: 't', sub: 'u' } }, created.id);
    expect(detail.highlights[0].hook3s).toBeTruthy();
    const drafts = await controller.drafts({ user: { tenantId: 't', sub: 'u' } }, created.id, { highlightIndex: 0 });
    expect(drafts.drafts).toHaveLength(5);
    expect(store.drafts.map((item) => item.platform)).toEqual(['douyin', 'xhs', 'weixin', 'bilibili', 'kuaishou']);
  });

  it('本地桩环境下未配置密钥也可以完成切片，且不请求外部转写', async () => {
    const fetchImpl = jest.fn();
    const store = new MemoryClipStore();
    const service = new ClipService(store, undefined, {
      env: { NODE_ENV: 'test', AI_LOCAL_STUB: '1' },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      ffmpegPresent: () => true,
      persistImpl: async () => ({ url: '/api/v1/video/media/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.mp4', bytes: 12, mimeType: 'video/mp4', storage: 'local' }),
      probeDurationImpl: async () => 24,
      extractAudioImpl: async () => Buffer.from('wav'),
      renderImpl: async () => fixture('video/mp4'),
    });
    const created = await service.create('t', 'u', { fileBuffer: fixture('video/mp4') }, { wait: true });
    expect(created.status).toBe('completed');
    expect(created.highlights.length).toBeGreaterThanOrEqual(3);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('拒绝非视频文件', async () => {
    const { service } = setup();
    await expect(service.create('t', 'u', { fileBuffer: Buffer.from('not-a-video'), name: 'a.mp4' }, { wait: true }))
      .rejects.toBeInstanceOf(HttpException);
  });
});
