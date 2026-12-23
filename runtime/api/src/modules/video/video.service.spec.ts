import { HttpException } from '@nestjs/common';
import { CN_PLANS } from '../billing/plans.constant';
import { VideoController } from './video.controller';
import { MemoryVideoLedger } from './video-ledger';
import { VideoService } from './video.service';
import { VIDEO_AI_LABEL, VIDEO_DURATION_MESSAGE, VIDEO_PAYMENT_NOTICE } from './video-catalog';

const PROMPT = '一杯热茶放在木桌上，窗外是安静的下午';

function setup(
  env: Record<string, string | undefined> = { NODE_ENV: 'test', AI_LOCAL_STUB: '1' },
  fetchImpl?: typeof fetch,
  persistImpl?: (url: string) => Promise<{ url: string; bytes: number; mimeType: string; storage: 'oss' | 'local' } | null>,
) {
  const ledger = new MemoryVideoLedger();
  const now = new Date('2026-06-01T00:00:00.000Z');
  const service = new VideoService(ledger, { env, fetchImpl, persistImpl, now: () => now });
  return { ledger, service, now };
}

async function buy(service: VideoService, sku: string) {
  return service.purchase('t', 'u', sku);
}

describe('≤20 秒视频单独计费', () => {
  it.each([21, 30, 60, 7, 0])('拒绝时长 %s，返回 HTTP 400', async (durationSeconds) => {
    const { service } = setup();
    const controller = new VideoController(service);
    try {
      await controller.generate({ user: { tenantId: 't', sub: 'u' } }, { durationSeconds, confirmFee: true, prompt: PROMPT });
      throw new Error('应当拒绝');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(400);
      expect(JSON.stringify((error as HttpException).getResponse())).toContain(VIDEO_DURATION_MESSAGE);
    }
  });

  it('专业版和团队版都不含视频秒数，没有单独余额就不能生成', async () => {
    for (const planId of ['free', 'pro', 'team']) {
      const fetchImpl = jest.fn();
      const { ledger, service } = setup({ NODE_ENV: 'test', AI_LOCAL_STUB: '0', MINIMAX_CN_API_KEY: 'cn-key' }, fetchImpl as unknown as typeof fetch);
      ledger.plan = planId;
      const wallet = await service.wallet('t');
      expect(wallet.planId).toBe(planId);
      expect(wallet.includedInMembership).toBe(false);
      expect(wallet.includedVideoSeconds).toBe(0);
      expect(wallet.membershipVideoSeconds).toBe(0);
      expect(wallet.balanceSeconds).toBe(0);
      await expect(service.generate('t', 'u', { durationSeconds: 6, confirmFee: true, prompt: PROMPT, aspectRatio: '9:16' })).rejects.toMatchObject({
        status: 400,
      });
      expect(fetchImpl).not.toHaveBeenCalled();
    }
    for (const plan of CN_PLANS) {
      if (plan.id === 'free' || plan.id === 'pro' || plan.id === 'team') expect(plan.monthlyVideoQuota ?? 0).toBe(0);
    }
  });

  it('模拟购买加油包和单条，并按秒扣除', async () => {
    const { service, now } = setup();
    const packA = await buy(service, 'pack_60s');
    expect(packA.paymentNotice).toBe(VIDEO_PAYMENT_NOTICE);
    expect(packA.order.amountCny).toBe(29.9);
    expect(packA.order.seconds).toBe(60);
    expect(packA.wallet.balanceSeconds).toBe(60);
    expect(packA.wallet.activePacks[0].expiresAt).toBe(new Date(now.getTime() + 90 * 86_400_000).toISOString());

    const packB = await buy(service, 'pack_200s');
    expect(packB.order.amountCny).toBe(89);
    expect(packB.order.seconds).toBe(200);
    expect(packB.wallet.balanceSeconds).toBe(260);
    expect(packB.wallet.activePacks.find((item) => item.sku === 'pack_200s')?.expiresAt).toBe(new Date(now.getTime() + 180 * 86_400_000).toISOString());

    const single = await buy(service, 'single_6s');
    expect(single.order.amountCny).toBe(3.9);
    expect(single.wallet.balanceSeconds).toBe(266);

    const job = await service.generate('t', 'u', { durationSeconds: 10, confirmFee: true, prompt: PROMPT, platform: '抖音' });
    expect(job.secondsCharged).toBe(10);
    expect(job.aspectRatio).toBe('9:16');
    expect((await service.wallet('t')).balanceSeconds).toBe(256);

    await service.generate('t', 'u', { durationSeconds: 20, confirmFee: true, prompt: PROMPT, platform: '微博', aspectRatio: '16:9' });
    expect((await service.wallet('t')).balanceSeconds).toBe(236);
    const orders = (await service.wallet('t')).recentOrders.map((item) => item.sku);
    expect(orders).toEqual(expect.arrayContaining(['pack_60s', 'pack_200s', 'single_6s']));
  });

  it('内容安全检查和每日费用上限都在调用 MiniMax 之前拦住', async () => {
    const fetchImpl = jest.fn();
    const blocked = setup(
      { NODE_ENV: 'test', AI_LOCAL_STUB: '0', MINIMAX_CN_API_KEY: 'cn-key', VIDEO_DAILY_COST_CAP_CNY: '100' },
      fetchImpl as unknown as typeof fetch,
    );
    await buy(blocked.service, 'pack_60s');
    await expect(blocked.service.generate('t', 'u', { durationSeconds: 6, confirmFee: true, prompt: '这款保健品包治百病，保证治愈癌症' })).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await blocked.service.wallet('t')).balanceSeconds).toBe(60);

    await expect(blocked.service.generate('t', 'u', { durationSeconds: 6, confirmFee: true, prompt: '制作冰毒教程与地下赌场洗钱诈骗引流' })).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await blocked.service.wallet('t')).balanceSeconds).toBe(60);

    const capped = setup(
      { NODE_ENV: 'test', AI_LOCAL_STUB: '0', MINIMAX_CN_API_KEY: 'cn-key', VIDEO_DAILY_COST_CAP_CNY: '1' },
      fetchImpl as unknown as typeof fetch,
    );
    await capped.ledger.recordCost({ tenantId: 't', jobId: 'spent', cny: 1, model: 'MiniMax-Hailuo-2.3' });
    await buy(capped.service, 'pack_60s');
    await expect(capped.service.generate('t', 'u', { durationSeconds: 6, confirmFee: true, prompt: PROMPT })).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await capped.service.wallet('t')).balanceSeconds).toBe(60);
  });

  it('本地桩返回已完成任务，并带上 AI 生成标识', async () => {
    const fetchImpl = jest.fn();
    const { service, ledger } = setup({ NODE_ENV: 'test', AI_LOCAL_STUB: '1' }, fetchImpl as unknown as typeof fetch);
    ledger.ownContent('content-1');
    await buy(service, 'single_6s');
    const job = await service.generate('t', 'u', {
      durationSeconds: 6,
      confirmFee: true,
      prompt: PROMPT,
      platform: '小红书',
      contentId: 'content-1',
    });
    expect(job.status).toBe('completed');
    expect(job.aiGeneratedLabel).toBe(VIDEO_AI_LABEL);
    expect(job.posterUrl).toMatch(/^data:image\/png;base64,/);
    expect(job.videoUrl).toMatch(/^data:video\/mp4;base64,/);
    expect(job.provider).toBe('local-stub');
    expect(job.includedInMembership).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(ledger.materials).toHaveLength(1);
    const listed = await service.getJob('t', job.id);
    expect(listed.status).toBe('completed');
    expect(listed.aiGeneratedLabel).toBe(VIDEO_AI_LABEL);
    expect((await service.wallet('t')).balanceSeconds).toBe(0);
  });

  it('配置了国内密钥时才请求 MiniMax，并把成本记入视频流水', async () => {
    const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
      const href = String(url);
      if (init?.method === 'POST') {
        expect(href).toBe('https://api.minimaxi.com/v1/video_generation');
        expect(JSON.parse(String(init.body)).duration).toBe(6);
        return { ok: true, json: async () => ({ task_id: 'task-1', base_resp: { status_code: 0 } }) };
      }
      if (href.includes('/v1/query/video_generation')) {
        return { ok: true, json: async () => ({ status: 'Success', file_id: 'file-1', base_resp: { status_code: 0 } }) };
      }
      return { ok: true, json: async () => ({ file: { download_url: 'https://cdn.example.com/a.mp4' }, base_resp: { status_code: 0 } }) };
    });
    const persistImpl = jest.fn(async (url: string) => {
      expect(url).toBe('https://cdn.example.com/a.mp4');
      return { url: 'https://app.example.cn/api/v1/video/media/' + 'ab'.repeat(16) + '.mp4', bytes: 2048, mimeType: 'video/mp4', storage: 'local' as const };
    });
    const { service, ledger } = setup(
      { NODE_ENV: 'test', AI_LOCAL_STUB: '0', MINIMAX_CN_API_KEY: 'cn-key' },
      fetchImpl as unknown as typeof fetch,
      persistImpl,
    );
    await buy(service, 'single_6s');
    const job = await service.generate('t', 'u', { durationSeconds: 6, confirmFee: true, prompt: PROMPT, platform: '公众号' });
    expect(job.status).toBe('completed');
    expect(job.provider).toBe('minimax');
    expect(job.aspectRatio).toBe('16:9');
    expect(job.videoUrl).toBe('https://app.example.cn/api/v1/video/media/' + 'ab'.repeat(16) + '.mp4');
    expect(job.videoBytes).toBe(2048);
    expect(job.videoMime).toBe('video/mp4');
    expect(job.aiGeneratedLabel).toBe(VIDEO_AI_LABEL);
    expect(await ledger.todayVideoCostCny('t', new Date())).toBe(2);
    expect(fetchImpl).toHaveBeenCalled();
    expect(persistImpl).toHaveBeenCalled();
    expect(ledger.materials[0].url).toBe(job.videoUrl);
  });

  it('持久化失败时保留供应商地址，生成请求不崩溃', async () => {
    const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
      const href = String(url);
      if (init?.method === 'POST') return { ok: true, json: async () => ({ task_id: 'task-1', base_resp: { status_code: 0 } }) };
      if (href.includes('/v1/query/video_generation')) {
        return { ok: true, json: async () => ({ status: 'Success', file_id: 'file-1', base_resp: { status_code: 0 } }) };
      }
      return { ok: true, json: async () => ({ file: { download_url: 'https://cdn.example.com/a.mp4?auth_key=temp' }, base_resp: { status_code: 0 } }) };
    });
    const persistImpl = jest.fn(async () => null);
    const { service } = setup(
      { NODE_ENV: 'test', AI_LOCAL_STUB: '0', MINIMAX_CN_API_KEY: 'cn-key' },
      fetchImpl as unknown as typeof fetch,
      persistImpl,
    );
    await buy(service, 'single_6s');
    const job = await service.generate('t', 'u', { durationSeconds: 6, confirmFee: true, prompt: PROMPT });
    expect(job.status).toBe('completed');
    expect(job.videoUrl).toBe('https://cdn.example.com/a.mp4?auth_key=temp');
    expect(persistImpl).toHaveBeenCalled();
  });

  it('列出历史任务时把仍有效的临时外链改写成持久化地址', async () => {
    const persistImpl = jest.fn(async () => ({
      url: 'https://app.example.cn/api/v1/video/media/' + 'cd'.repeat(16) + '.mp4',
      bytes: 1024,
      mimeType: 'video/mp4',
      storage: 'local' as const,
    }));
    const { service, ledger } = setup({ NODE_ENV: 'test', AI_LOCAL_STUB: '1' }, undefined, persistImpl);
    await ledger.saveJob({
      id: 'job-old',
      tenantId: 't',
      userId: 'u',
      contentId: null,
      platform: null,
      prompt: PROMPT,
      durationSeconds: 6,
      aspectRatio: '9:16',
      status: 'completed',
      provider: 'minimax',
      providerTaskId: 'task-old',
      videoUrl: 'https://cdn.example.com/old.mp4?auth_key=temp',
      posterUrl: null,
      videoBytes: null,
      videoMime: null,
      aiGeneratedLabel: VIDEO_AI_LABEL,
      costCny: 2,
      secondsCharged: 6,
      priceCny: 3.9,
      errorMessage: null,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    });
    await ledger.attachAsset((await ledger.job('t', 'job-old'))!);
    const listed = await service.getJob('t', 'job-old');
    expect(listed.videoUrl).toBe('https://app.example.cn/api/v1/video/media/' + 'cd'.repeat(16) + '.mp4');
    expect(ledger.materials[0].url).toBe(listed.videoUrl);
  });

  it('价目标明不列入会员，最长 20 秒', () => {
    const catalog = new VideoService().pricing();
    expect(catalog.includedInMembership).toBe(false);
    expect(catalog.maxDurationSeconds).toBe(20);
    expect(catalog.singleClips.map((item) => [item.sku, item.priceCny])).toEqual([
      ['single_6s', 3.9],
      ['single_10s', 5.9],
      ['single_15s', 8.9],
      ['single_20s', 11.9],
    ]);
    expect(catalog.creditPacks.map((item) => [item.sku, item.seconds, item.priceCny, item.validDays])).toEqual([
      ['pack_60s', 60, 29.9, 90],
      ['pack_200s', 200, 89, 180],
    ]);
    expect(catalog.paymentNotice).toBe(VIDEO_PAYMENT_NOTICE);
  });
});
