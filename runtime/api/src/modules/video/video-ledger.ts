import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { chinaDayStart } from '../../common/china-period';
import type { CreditLot } from './video-rules';
import { VIDEO_AI_LABEL } from './video-catalog';

export interface VideoOrderRecord {
  id: string;
  tenantId: string;
  userId: string;
  orderNo: string;
  sku: string;
  productName: string;
  seconds: number;
  amountCny: number;
  paymentNotice: string;
  status: 'paid';
  paidAt: string;
}

export interface VideoJobRecord {
  id: string;
  tenantId: string;
  userId: string;
  contentId: string | null;
  platform: string | null;
  prompt: string;
  durationSeconds: number;
  aspectRatio: '9:16' | '16:9';
  status: 'processing' | 'completed' | 'failed';
  provider: 'local-stub' | 'minimax';
  providerTaskId: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
  videoBytes: number | null;
  videoMime: string | null;
  aiGeneratedLabel: string;
  costCny: number;
  secondsCharged: number;
  priceCny: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VideoLedger {
  planId(tenantId: string): Promise<string>;
  lots(tenantId: string): Promise<CreditLot[]>;
  insertLot(lot: CreditLot): Promise<void>;
  setLotSeconds(id: string, secondsLeft: number): Promise<void>;
  orders(tenantId: string): Promise<VideoOrderRecord[]>;
  insertOrder(order: VideoOrderRecord): Promise<void>;
  saveJob(job: VideoJobRecord): Promise<void>;
  jobs(tenantId: string): Promise<VideoJobRecord[]>;
  job(tenantId: string, id: string): Promise<VideoJobRecord | null>;
  todayVideoCostCny(tenantId: string, now: Date): Promise<number>;
  recordCost(entry: { tenantId: string; jobId: string; cny: number; model: string }): Promise<void>;
  contentOwned(tenantId: string, contentId: string): Promise<boolean>;
  attachAsset(job: VideoJobRecord): Promise<void>;
  rewritePersistedUrl(job: VideoJobRecord, previousUrl: string): Promise<void>;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export class MemoryVideoLedger implements VideoLedger {
  plan = 'free';
  readonly materials: Array<{ tenantId: string; url: string; poster: string | null; seconds: number }> = [];
  private readonly lotRows: CreditLot[] = [];
  private readonly orderRows: VideoOrderRecord[] = [];
  private readonly jobRows: VideoJobRecord[] = [];
  private cost = 0;
  private readonly contents = new Set<string>();

  async planId(_tenantId: string): Promise<string> {
    return this.plan;
  }

  async lots(tenantId: string): Promise<CreditLot[]> {
    return this.lotRows.filter((lot) => lot.tenantId === tenantId).map((lot) => ({ ...lot }));
  }

  async insertLot(lot: CreditLot): Promise<void> {
    this.lotRows.push({ ...lot });
  }

  async setLotSeconds(id: string, secondsLeft: number): Promise<void> {
    const lot = this.lotRows.find((item) => item.id === id);
    if (lot) lot.secondsLeft = secondsLeft;
  }

  async orders(tenantId: string): Promise<VideoOrderRecord[]> {
    return this.orderRows.filter((order) => order.tenantId === tenantId).map((order) => ({ ...order }));
  }

  async insertOrder(order: VideoOrderRecord): Promise<void> {
    this.orderRows.push({ ...order });
  }

  async saveJob(job: VideoJobRecord): Promise<void> {
    const index = this.jobRows.findIndex((item) => item.id === job.id);
    if (index >= 0) this.jobRows[index] = { ...job };
    else this.jobRows.push({ ...job });
  }

  async jobs(tenantId: string): Promise<VideoJobRecord[]> {
    return this.jobRows.filter((job) => job.tenantId === tenantId).map((job) => ({ ...job }));
  }

  async job(tenantId: string, id: string): Promise<VideoJobRecord | null> {
    const found = this.jobRows.find((job) => job.tenantId === tenantId && job.id === id);
    return found ? { ...found } : null;
  }

  async todayVideoCostCny(_tenantId: string, _now: Date): Promise<number> {
    return this.cost;
  }

  async recordCost(entry: { tenantId: string; jobId: string; cny: number; model: string }): Promise<void> {
    this.cost += entry.cny;
  }

  ownContent(contentId: string) {
    this.contents.add(contentId);
  }

  async contentOwned(_tenantId: string, contentId: string): Promise<boolean> {
    if (this.contents.size === 0) return true;
    return this.contents.has(contentId);
  }

  async attachAsset(job: VideoJobRecord): Promise<void> {
    if (!job.videoUrl) return;
    this.materials.push({ tenantId: job.tenantId, url: job.videoUrl, poster: job.posterUrl, seconds: job.durationSeconds });
  }

  async rewritePersistedUrl(job: VideoJobRecord, previousUrl: string): Promise<void> {
    for (const material of this.materials) {
      if (material.tenantId === job.tenantId && material.url === previousUrl && job.videoUrl) material.url = job.videoUrl;
    }
  }
}

export class PrismaVideoLedger implements VideoLedger {
  constructor(private readonly prisma: PrismaService) {}

  async planId(tenantId: string): Promise<string> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: true } });
    return tenant?.plan || 'free';
  }

  async lots(tenantId: string): Promise<CreditLot[]> {
    const rows = await this.prisma.videoCreditLot.findMany({ where: { tenant_id: tenantId }, orderBy: { created_at: 'asc' } });
    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      orderId: row.order_id,
      sku: row.sku,
      kind: row.kind as CreditLot['kind'],
      secondsTotal: row.seconds_total,
      secondsLeft: row.seconds_left,
      priceCny: row.price_cny,
      expiresAt: iso(row.expires_at),
      createdAt: row.created_at.toISOString(),
    }));
  }

  async insertLot(lot: CreditLot): Promise<void> {
    await this.prisma.videoCreditLot.create({
      data: {
        id: lot.id,
        tenant_id: lot.tenantId,
        user_id: lot.userId,
        order_id: lot.orderId,
        sku: lot.sku,
        kind: lot.kind,
        seconds_total: lot.secondsTotal,
        seconds_left: lot.secondsLeft,
        price_cny: lot.priceCny,
        expires_at: lot.expiresAt ? new Date(lot.expiresAt) : null,
        created_at: new Date(lot.createdAt),
      },
    });
  }

  async setLotSeconds(id: string, secondsLeft: number): Promise<void> {
    await this.prisma.videoCreditLot.update({ where: { id }, data: { seconds_left: secondsLeft } });
  }

  async orders(tenantId: string): Promise<VideoOrderRecord[]> {
    const rows = await this.prisma.videoOrder.findMany({ where: { tenant_id: tenantId }, orderBy: { created_at: 'desc' }, take: 20 });
    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      orderNo: row.order_no,
      sku: row.sku,
      productName: row.product_name,
      seconds: row.seconds,
      amountCny: row.amount_cny,
      paymentNotice: row.payment_notice,
      status: 'paid',
      paidAt: row.paid_at.toISOString(),
    }));
  }

  async insertOrder(order: VideoOrderRecord): Promise<void> {
    await this.prisma.videoOrder.create({
      data: {
        id: order.id,
        tenant_id: order.tenantId,
        user_id: order.userId,
        order_no: order.orderNo,
        sku: order.sku,
        product_name: order.productName,
        seconds: order.seconds,
        amount_cny: order.amountCny,
        payment_notice: order.paymentNotice,
        status: order.status,
        paid_at: new Date(order.paidAt),
      },
    });
  }

  async saveJob(job: VideoJobRecord): Promise<void> {
    const data = {
      tenant_id: job.tenantId,
      user_id: job.userId,
      content_id: job.contentId,
      platform: job.platform,
      prompt: job.prompt,
      duration_seconds: job.durationSeconds,
      aspect_ratio: job.aspectRatio,
      status: job.status,
      provider: job.provider,
      provider_task_id: job.providerTaskId,
      video_url: job.videoUrl,
      poster_url: job.posterUrl,
      video_bytes: job.videoBytes,
      video_mime: job.videoMime,
      ai_generated_label: job.aiGeneratedLabel,
      cost_cny: job.costCny,
      seconds_charged: job.secondsCharged,
      price_cny: job.priceCny,
      error_message: job.errorMessage,
      updated_at: new Date(job.updatedAt),
    };
    await this.prisma.videoJob.upsert({
      where: { id: job.id },
      create: { id: job.id, ...data, created_at: new Date(job.createdAt) },
      update: data,
    });
  }

  async jobs(tenantId: string): Promise<VideoJobRecord[]> {
    const rows = await this.prisma.videoJob.findMany({ where: { tenant_id: tenantId }, orderBy: { created_at: 'desc' }, take: 50 });
    return rows.map((row) => this.toJob(row));
  }

  async job(tenantId: string, id: string): Promise<VideoJobRecord | null> {
    const row = await this.prisma.videoJob.findFirst({ where: { id, tenant_id: tenantId } });
    return row ? this.toJob(row) : null;
  }

  async todayVideoCostCny(tenantId: string, now: Date): Promise<number> {
    const aggregate = await this.prisma.costLedger.aggregate({
      where: { tenant_id: tenantId, source: 'video', created_at: { gte: chinaDayStart(now) } },
      _sum: { cost_est_cny: true },
    });
    return Number(aggregate._sum.cost_est_cny || 0);
  }

  async recordCost(entry: { tenantId: string; jobId: string; cny: number; model: string }): Promise<void> {
    await this.prisma.costLedger.create({
      data: {
        id: randomUUID(),
        tenant_id: entry.tenantId,
        source: 'video',
        tokens_used: 0,
        cost_est_usd: 0,
        cost_est_cny: entry.cny,
        model_name: entry.model,
        ref_id: entry.jobId,
      },
    });
  }

  async contentOwned(tenantId: string, contentId: string): Promise<boolean> {
    const row = await this.prisma.content.findFirst({ where: { id: contentId, tenant_id: tenantId }, select: { id: true } });
    return Boolean(row);
  }

  async attachAsset(job: VideoJobRecord): Promise<void> {
    if (!job.videoUrl) return;
    await this.prisma.material.create({
      data: {
        tenant_id: job.tenantId,
        created_by: job.userId,
        material_type: 'video',
        name: `AI短视频 ${job.durationSeconds}秒`,
        description: VIDEO_AI_LABEL,
        file_url: job.videoUrl,
        file_size: job.videoBytes,
        file_format: job.videoMime || 'mp4',
        duration_seconds: job.durationSeconds,
      },
    });
    if (!job.contentId) return;
    const content = await this.prisma.content.findFirst({ where: { id: job.contentId, tenant_id: job.tenantId } });
    if (!content) return;
    const media = Array.isArray(content.media_urls) ? [...(content.media_urls as unknown[])].map(String) : [];
    if (!media.includes(job.videoUrl)) media.push(job.videoUrl);
    await this.prisma.content.update({
      where: { id: content.id },
      data: {
        media_urls: media,
        ...(content.cover_url ? {} : { cover_url: job.posterUrl }),
      },
    });
  }

  async rewritePersistedUrl(job: VideoJobRecord, previousUrl: string): Promise<void> {
    if (!job.videoUrl || !previousUrl || previousUrl === job.videoUrl) return;
    await this.prisma.material.updateMany({
      where: { tenant_id: job.tenantId, file_url: previousUrl },
      data: {
        file_url: job.videoUrl,
        file_size: job.videoBytes,
        file_format: job.videoMime || 'mp4',
      },
    });
    if (!job.contentId) return;
    const content = await this.prisma.content.findFirst({ where: { id: job.contentId, tenant_id: job.tenantId } });
    if (!content) return;
    const media = Array.isArray(content.media_urls) ? [...(content.media_urls as unknown[])].map(String) : [];
    const next = media.map((url) => (url === previousUrl ? job.videoUrl! : url));
    if (!next.includes(job.videoUrl)) next.push(job.videoUrl);
    await this.prisma.content.update({ where: { id: content.id }, data: { media_urls: next } });
  }

  private toJob(row: {
    id: string;
    tenant_id: string;
    user_id: string;
    content_id: string | null;
    platform: string | null;
    prompt: string;
    duration_seconds: number;
    aspect_ratio: string;
    status: string;
    provider: string;
    provider_task_id: string | null;
    video_url: string | null;
    poster_url: string | null;
    video_bytes?: number | null;
    video_mime?: string | null;
    ai_generated_label: string;
    cost_cny: number;
    seconds_charged: number;
    price_cny: number;
    error_message: string | null;
    created_at: Date;
    updated_at: Date;
  }): VideoJobRecord {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      contentId: row.content_id,
      platform: row.platform,
      prompt: row.prompt,
      durationSeconds: row.duration_seconds,
      aspectRatio: row.aspect_ratio === '16:9' ? '16:9' : '9:16',
      status: row.status === 'completed' || row.status === 'failed' ? row.status : 'processing',
      provider: row.provider === 'minimax' ? 'minimax' : 'local-stub',
      providerTaskId: row.provider_task_id,
      videoUrl: row.video_url,
      posterUrl: row.poster_url,
      videoBytes: row.video_bytes ?? null,
      videoMime: row.video_mime ?? null,
      aiGeneratedLabel: row.ai_generated_label,
      costCny: row.cost_cny,
      secondsCharged: row.seconds_charged,
      priceCny: row.price_cny,
      errorMessage: row.error_message,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }
}
