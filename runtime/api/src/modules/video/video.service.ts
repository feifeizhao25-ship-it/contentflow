import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  VIDEO_AI_LABEL,
  VIDEO_DURATION_MESSAGE,
  VIDEO_MEMBERSHIP_NOTICE,
  VIDEO_PAYMENT_NOTICE,
  findVideoSku,
  membershipIncludedVideoSeconds,
  parseDurationSeconds,
  singleClipPrice,
  videoPricingCatalog,
  type VideoDuration,
} from './video-catalog';
import {
  balanceSeconds,
  dailyVideoCapCny,
  estimateVideoCostCny,
  resolveVideoAspect,
  spendSeconds,
  videoCapExceeded,
  videoPromptBlock,
  type AspectRatio,
  type CreditLot,
} from './video-rules';
import { createMinimaxPortraitFrame, createMinimaxVideo, queryMinimaxVideo, videoEngineMode, videoModelName, MinimaxVideoError } from './minimax-video';
import { stubVideoAsset } from './video-stub';
import { MemoryVideoLedger, type VideoJobRecord, type VideoLedger, type VideoOrderRecord } from './video-ledger';
import { needsPersist, persistGeneratedVideo, safeMediaHost, type PersistedVideo } from './video-persist';
import { appendSignedMediaQuery } from '../../common/media-access';

export interface VideoRuntime {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  persistImpl?: (url: string) => Promise<PersistedVideo | null>;
}

function fail(message: string, status = HttpStatus.BAD_REQUEST): never {
  throw new HttpException({ message, error: 'VIDEO_REJECTED' }, status);
}

function presentJob(job: VideoJobRecord) {
  return {
    id: job.id,
    status: job.status,
    prompt: job.prompt,
    durationSeconds: job.durationSeconds,
    aspectRatio: job.aspectRatio,
    platform: job.platform,
    contentId: job.contentId,
    posterUrl: job.posterUrl,
    videoUrl: job.videoUrl,
    playbackUrl: job.videoUrl ? appendSignedMediaQuery(job.videoUrl, job.tenantId) : job.videoUrl,
    videoBytes: job.videoBytes,
    videoMime: job.videoMime,
    aiGeneratedLabel: job.aiGeneratedLabel || VIDEO_AI_LABEL,
    provider: job.provider,
    priceCny: job.priceCny,
    secondsCharged: job.secondsCharged,
    includedInMembership: false as const,
    createdAt: job.createdAt,
    errorMessage: job.errorMessage,
  };
}

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);

  constructor(
    private readonly ledger: VideoLedger = new MemoryVideoLedger(),
    private readonly runtime: VideoRuntime = {},
  ) {}

  pricing() {
    return videoPricingCatalog();
  }

  private now(): Date {
    return this.runtime.now ? this.runtime.now() : new Date();
  }

  private env(): Record<string, string | undefined> {
    return this.runtime.env ?? process.env;
  }

  async wallet(tenantId: string) {
    const now = this.now();
    const [planId, lots, orders] = await Promise.all([
      this.ledger.planId(tenantId),
      this.ledger.lots(tenantId),
      this.ledger.orders(tenantId),
    ]);
    const active = lots.filter((lot) => lot.secondsLeft > 0 && lot.kind !== 'refund' && (!lot.expiresAt || new Date(lot.expiresAt).getTime() > now.getTime()));
    return {
      includedInMembership: false as const,
      includedVideoSeconds: membershipIncludedVideoSeconds(planId),
      membershipVideoSeconds: membershipIncludedVideoSeconds(planId),
      planId,
      balanceSeconds: balanceSeconds(lots, now),
      maxDurationSeconds: 20,
      notice: VIDEO_MEMBERSHIP_NOTICE,
      paymentNotice: VIDEO_PAYMENT_NOTICE,
      activePacks: active.map((lot) => ({
        id: lot.id,
        sku: lot.sku,
        kind: lot.kind,
        secondsTotal: lot.secondsTotal,
        secondsLeft: lot.secondsLeft,
        priceCny: lot.priceCny,
        expiresAt: lot.expiresAt,
      })),
      recentOrders: orders.slice(0, 20).map((order) => ({
        id: order.id,
        orderNo: order.orderNo,
        sku: order.sku,
        productName: order.productName,
        seconds: order.seconds,
        amountCny: order.amountCny,
        status: order.status,
        paymentNotice: order.paymentNotice,
        paidAt: order.paidAt,
      })),
    };
  }

  async purchase(tenantId: string, userId: string, skuRaw: unknown) {
    const sku = findVideoSku(String(skuRaw ?? '').trim());
    if (!sku) fail('没有这个视频商品');
    const now = this.now();
    const order: VideoOrderRecord = {
      id: randomUUID(),
      tenantId,
      userId,
      orderNo: `VV${now.getTime().toString(36)}${randomUUID().slice(0, 8)}`,
      sku: sku.sku,
      productName: sku.name,
      seconds: sku.seconds,
      amountCny: sku.priceCny,
      paymentNotice: VIDEO_PAYMENT_NOTICE,
      status: 'paid',
      paidAt: now.toISOString(),
    };
    const expiresAt = sku.validDays ? new Date(now.getTime() + sku.validDays * 86_400_000).toISOString() : null;
    const lot: CreditLot = {
      id: randomUUID(),
      tenantId,
      userId,
      orderId: order.id,
      sku: sku.sku,
      kind: sku.kind,
      secondsTotal: sku.seconds,
      secondsLeft: sku.seconds,
      priceCny: sku.priceCny,
      expiresAt,
      createdAt: now.toISOString(),
    };
    await this.ledger.insertOrder(order);
    await this.ledger.insertLot(lot);
    const wallet = await this.wallet(tenantId);
    return {
      paymentNotice: VIDEO_PAYMENT_NOTICE,
      order: {
        id: order.id,
        orderNo: order.orderNo,
        sku: order.sku,
        productName: order.productName,
        seconds: order.seconds,
        amountCny: order.amountCny,
        status: order.status,
        paidAt: order.paidAt,
      },
      wallet,
    };
  }

  async generate(tenantId: string, userId: string, body: Record<string, unknown>) {
    const duration = parseDurationSeconds(body?.durationSeconds);
    if (!duration) fail(VIDEO_DURATION_MESSAGE);
    if (body?.confirmFee !== true) fail('请先确认本次视频的费用和秒数，再生成');
    const blocked = videoPromptBlock(body?.prompt);
    if (blocked) fail(blocked);
    const prompt = String(body.prompt).trim();
    const aspectResult = resolveVideoAspect(typeof body.platform === 'string' ? body.platform : undefined, body.aspectRatio);
    if ('error' in aspectResult) fail(aspectResult.error);
    const contentId = typeof body.contentId === 'string' && body.contentId.trim() ? body.contentId.trim() : null;
    if (contentId && !(await this.ledger.contentOwned(tenantId, contentId))) fail('内容不存在');

    const env = this.env();
    const mode = videoEngineMode(env);
    if (mode === 'unconfigured') {
      throw new HttpException({ message: '视频生成尚未配置密钥，不能生成', error: 'VIDEO_NOT_CONFIGURED' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const estimate = estimateVideoCostCny(duration);
    const spent = await this.ledger.todayVideoCostCny(tenantId, this.now());
    if (videoCapExceeded(spent, estimate, dailyVideoCapCny(env))) {
      fail('今日视频生成费用已达上限，请明天再试');
    }

    const now = this.now();
    const lots = await this.ledger.lots(tenantId);
    const spentLots = spendSeconds(lots, duration, now);
    if (!spentLots) fail('视频秒数余额不足，请单独购买。不列入会员，单独计费');
    for (const lot of spentLots.lots) {
      const before = lots.find((item) => item.id === lot.id);
      if (before && before.secondsLeft !== lot.secondsLeft) await this.ledger.setLotSeconds(lot.id, lot.secondsLeft);
    }

    const platform = typeof body.platform === 'string' && body.platform.trim() ? body.platform.trim().slice(0, 20) : null;
    const job = this.blankJob({ tenantId, userId, contentId, platform, prompt, duration, aspect: aspectResult.aspect, now });
    try {
      if (mode === 'stub') {
        const stub = stubVideoAsset(aspectResult.aspect);
        job.status = 'completed';
        job.provider = 'local-stub';
        job.posterUrl = stub.posterUrl;
        job.videoUrl = stub.videoUrl;
        job.aiGeneratedLabel = stub.aiGeneratedLabel;
      } else {
        const firstFrameImage = aspectResult.aspect === '9:16'
          ? await createMinimaxPortraitFrame({ env, prompt, fetchImpl: this.runtime.fetchImpl })
          : null;
        const created = await createMinimaxVideo({
          env,
          prompt,
          duration,
          aspect: aspectResult.aspect,
          firstFrameImage: firstFrameImage || undefined,
          fetchImpl: this.runtime.fetchImpl,
        });
        job.provider = 'minimax';
        job.providerTaskId = created.taskId;
        job.costCny = estimate;
        await this.ledger.recordCost({ tenantId, jobId: job.id, cny: estimate, model: videoModelName(env) });
        const queried = await queryMinimaxVideo({ env, taskId: created.taskId, fetchImpl: this.runtime.fetchImpl });
        if (queried.status === 'failed') throw new MinimaxVideoError('视频生成失败');
        if (queried.status === 'completed' && queried.videoUrl) {
          job.status = 'completed';
          await this.applyPersistedVideo(job, queried.videoUrl);
        }
      }
      job.updatedAt = this.now().toISOString();
      await this.ledger.saveJob(job);
      if (job.status === 'completed') await this.ledger.attachAsset(job);
      return presentJob(job);
    } catch (error) {
      for (const allocation of spentLots.allocations) {
        const current = (await this.ledger.lots(tenantId)).find((lot) => lot.id === allocation.lotId);
        if (current) await this.ledger.setLotSeconds(allocation.lotId, current.secondsLeft + allocation.seconds);
      }
      job.status = 'failed';
      job.secondsCharged = 0;
      job.errorMessage = '视频生成失败，秒数已退回';
      job.updatedAt = this.now().toISOString();
      await this.ledger.saveJob(job);
      if (error instanceof HttpException) throw error;
      fail(job.errorMessage);
    }
  }

  async listJobs(tenantId: string) {
    const jobs = await this.ledger.jobs(tenantId);
    const refreshed = [];
    for (const job of jobs) refreshed.push(await this.refresh(tenantId, job));
    return { jobs: refreshed.map(presentJob), notice: VIDEO_MEMBERSHIP_NOTICE };
  }

  async getJob(tenantId: string, id: string) {
    const job = await this.ledger.job(tenantId, id);
    if (!job) fail('没有找到这条视频', HttpStatus.NOT_FOUND);
    return presentJob(await this.refresh(tenantId, job));
  }

  /** 把 MiniMax 临时下载地址换成 OSS 或本地持久化地址。失败时保留原地址，不让生成请求崩溃。 */
  private async applyPersistedVideo(job: VideoJobRecord, sourceUrl: string): Promise<void> {
    job.videoUrl = sourceUrl;
    if (!needsPersist(sourceUrl, this.env())) return;
    const persisted = await this.persist(sourceUrl, job);
    if (!persisted) {
      this.logger.warn(`短视频持久化失败，暂时保留供应商地址 host=${safeMediaHost(sourceUrl)}`);
      return;
    }
    job.videoUrl = persisted.url;
    job.videoBytes = persisted.bytes;
    job.videoMime = persisted.mimeType;
    if (job.videoUrl) {
      const { rememberMediaOwnerFromUrl } = await import('../../common/media-access');
      await rememberMediaOwnerFromUrl(job.videoUrl, { tenantId: job.tenantId, userId: job.userId }, this.env()).catch(() => undefined);
    }
  }

  private persist(sourceUrl: string, job?: VideoJobRecord): Promise<PersistedVideo | null> {
    if (this.runtime.persistImpl) return this.runtime.persistImpl(sourceUrl);
    return persistGeneratedVideo(sourceUrl, {
      env: this.env(),
      tenantId: job?.tenantId,
      userId: job?.userId,
      aspectRatio: job?.aspectRatio,
    });
  }

  private async persistHistorical(job: VideoJobRecord): Promise<VideoJobRecord> {
    if (job.status !== 'completed' || !needsPersist(job.videoUrl, this.env())) return job;
    const previous = job.videoUrl!;
    const next: VideoJobRecord = { ...job };
    await this.applyPersistedVideo(next, previous);
    if (!next.videoUrl || next.videoUrl === previous) return job;
    next.updatedAt = this.now().toISOString();
    await this.ledger.saveJob(next);
    await this.ledger.rewritePersistedUrl(next, previous);
    return next;
  }

  private async refresh(tenantId: string, job: VideoJobRecord): Promise<VideoJobRecord> {
    if (job.status === 'completed') return this.persistHistorical(job);
    if (job.status !== 'processing' || job.provider !== 'minimax' || !job.providerTaskId) return job;
    try {
      const queried = await queryMinimaxVideo({ env: this.env(), taskId: job.providerTaskId, fetchImpl: this.runtime.fetchImpl });
      if (queried.status === 'processing') return job;
      const next: VideoJobRecord = {
        ...job,
        status: queried.status === 'completed' ? 'completed' : 'failed',
        videoUrl: queried.videoUrl ?? job.videoUrl,
        errorMessage: queried.status === 'failed' ? '视频生成失败' : null,
        updatedAt: this.now().toISOString(),
      };
      if (next.status === 'completed' && queried.videoUrl) await this.applyPersistedVideo(next, queried.videoUrl);
      await this.ledger.saveJob(next);
      if (next.status === 'completed') await this.ledger.attachAsset(next);
      return next;
    } catch {
      return job;
    }
  }

  private blankJob(input: {
    tenantId: string;
    userId: string;
    contentId: string | null;
    platform: string | null;
    prompt: string;
    duration: VideoDuration;
    aspect: AspectRatio;
    now: Date;
  }): VideoJobRecord {
    const stamp = input.now.toISOString();
    return {
      id: randomUUID(),
      tenantId: input.tenantId,
      userId: input.userId,
      contentId: input.contentId,
      platform: input.platform,
      prompt: input.prompt,
      durationSeconds: input.duration,
      aspectRatio: input.aspect,
      status: 'processing',
      provider: 'local-stub',
      providerTaskId: null,
      videoUrl: null,
      posterUrl: null,
      videoBytes: null,
      videoMime: null,
      aiGeneratedLabel: VIDEO_AI_LABEL,
      costCny: 0,
      secondsCharged: input.duration,
      priceCny: singleClipPrice(input.duration),
      errorMessage: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
  }
}
