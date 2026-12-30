import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { chinaDayStart, chinaMonthPeriod } from '../../common/china-period';
import { CLIP_SOURCE } from './clip-cost';
import type { HighlightClip } from './clip-highlights';
import type { SttTranscript } from './clip-stt';

export type ClipJobStatus = 'queued' | 'extracting' | 'transcribing' | 'highlighting' | 'rendering' | 'completed' | 'failed';

export interface ClipJobRecord {
  id: string;
  tenantId: string;
  userId: string;
  sourceKind: 'upload' | 'job';
  sourceJobId: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
  cropMode: 'center' | 'safe';
  status: ClipJobStatus;
  progress: number;
  durationSeconds: number | null;
  transcript: SttTranscript | null;
  highlights: HighlightClip[];
  costCny: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClipDraftInput {
  tenantId: string;
  userId: string;
  title: string;
  body: string;
  tags: string[];
  mediaUrl: string;
  platform: string;
}

export interface ClipStore {
  save(job: ClipJobRecord): Promise<void>;
  get(tenantId: string, id: string): Promise<ClipJobRecord | null>;
  list(tenantId: string): Promise<ClipJobRecord[]>;
  todayCostCny(tenantId: string, now: Date): Promise<number>;
  recordCost(entry: { tenantId: string; jobId: string; cny: number; model: string }): Promise<void>;
  bumpVideoUsage(tenantId: string, count: number): Promise<void>;
  createDraft(input: ClipDraftInput): Promise<{ id: string }>;
}

function iso(value: Date | string | null | undefined): string {
  const date = value instanceof Date ? value : new Date(String(value || Date.now()));
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

export class MemoryClipStore implements ClipStore {
  readonly jobsRows: ClipJobRecord[] = [];
  readonly drafts: ClipDraftInput[] = [];
  cost = 0;
  usage = 0;

  async save(job: ClipJobRecord): Promise<void> {
    const index = this.jobsRows.findIndex((row) => row.id === job.id && row.tenantId === job.tenantId);
    if (index >= 0) this.jobsRows[index] = { ...job };
    else this.jobsRows.unshift({ ...job });
  }

  async get(tenantId: string, id: string): Promise<ClipJobRecord | null> {
    return this.jobsRows.find((row) => row.id === id && row.tenantId === tenantId) ?? null;
  }

  async list(tenantId: string): Promise<ClipJobRecord[]> {
    return this.jobsRows.filter((row) => row.tenantId === tenantId);
  }

  async todayCostCny(): Promise<number> {
    return this.cost;
  }

  async recordCost(entry: { cny: number }): Promise<void> {
    this.cost += entry.cny;
  }

  async bumpVideoUsage(_tenantId: string, count: number): Promise<void> {
    this.usage += count;
  }

  async createDraft(input: ClipDraftInput): Promise<{ id: string }> {
    this.drafts.push(input);
    return { id: `draft-${this.drafts.length}` };
  }
}

export class PrismaClipStore implements ClipStore {
  constructor(private readonly prisma: PrismaService) {}

  async save(job: ClipJobRecord): Promise<void> {
    const data = {
      tenant_id: job.tenantId,
      user_id: job.userId,
      source_kind: job.sourceKind,
      source_job_id: job.sourceJobId,
      source_url: job.sourceUrl,
      source_name: job.sourceName,
      crop_mode: job.cropMode,
      status: job.status,
      progress: job.progress,
      duration_seconds: job.durationSeconds,
      transcript: job.transcript as never,
      highlights: job.highlights as never,
      cost_cny: job.costCny,
      error_message: job.errorMessage,
      updated_at: new Date(job.updatedAt),
    };
    await this.prisma.videoClipJob.upsert({
      where: { id: job.id },
      create: { id: job.id, ...data, created_at: new Date(job.createdAt) },
      update: data,
    });
  }

  async get(tenantId: string, id: string): Promise<ClipJobRecord | null> {
    const row = await this.prisma.videoClipJob.findFirst({ where: { id, tenant_id: tenantId } });
    return row ? this.toJob(row) : null;
  }

  async list(tenantId: string): Promise<ClipJobRecord[]> {
    const rows = await this.prisma.videoClipJob.findMany({
      where: { tenant_id: tenantId },
      orderBy: { created_at: 'desc' },
      take: 30,
    });
    return rows.map((row) => this.toJob(row));
  }

  async todayCostCny(tenantId: string, now: Date): Promise<number> {
    const aggregate = await this.prisma.costLedger.aggregate({
      where: { tenant_id: tenantId, source: CLIP_SOURCE, created_at: { gte: chinaDayStart(now) } },
      _sum: { cost_est_cny: true },
    });
    return Number(aggregate._sum.cost_est_cny || 0);
  }

  async recordCost(entry: { tenantId: string; jobId: string; cny: number; model: string }): Promise<void> {
    await this.prisma.costLedger.create({
      data: {
        id: randomUUID(),
        tenant_id: entry.tenantId,
        source: CLIP_SOURCE,
        tokens_used: 0,
        cost_est_usd: 0,
        cost_est_cny: entry.cny,
        model_name: entry.model,
        ref_id: entry.jobId,
      },
    });
  }

  async bumpVideoUsage(tenantId: string, count: number): Promise<void> {
    if (!Number.isSafeInteger(count) || count <= 0) return;
    const period = chinaMonthPeriod();
    await this.prisma.usageMeter.upsert({
      where: { tenant_id_period: { tenant_id: tenantId, period } },
      create: { tenant_id: tenantId, period, video_count: count },
      update: { video_count: { increment: count } },
    });
  }

  async createDraft(input: ClipDraftInput): Promise<{ id: string }> {
    const row = await this.prisma.content.create({
      data: {
        tenant_id: input.tenantId,
        created_by: input.userId,
        title: input.title.slice(0, 80),
        body: input.body,
        content_type: 'video',
        media_urls: [input.mediaUrl],
        tags: input.tags,
        status: 'draft',
        source: 'ai',
        ai_params: { platform: input.platform, from: 'video_clip' },
        ai_model: 'clip-highlight',
      },
    });
    return { id: row.id };
  }

  private toJob(row: {
    id: string;
    tenant_id: string;
    user_id: string;
    source_kind: string;
    source_job_id: string | null;
    source_url: string | null;
    source_name: string | null;
    crop_mode: string;
    status: string;
    progress: number;
    duration_seconds: number | null;
    transcript: unknown;
    highlights: unknown;
    cost_cny: number;
    error_message: string | null;
    created_at: Date;
    updated_at: Date;
  }): ClipJobRecord {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      sourceKind: row.source_kind === 'job' ? 'job' : 'upload',
      sourceJobId: row.source_job_id,
      sourceUrl: row.source_url,
      sourceName: row.source_name,
      cropMode: row.crop_mode === 'safe' ? 'safe' : 'center',
      status: row.status as ClipJobStatus,
      progress: row.progress,
      durationSeconds: row.duration_seconds,
      transcript: (row.transcript as SttTranscript) || null,
      highlights: Array.isArray(row.highlights) ? (row.highlights as HighlightClip[]) : [],
      costCny: row.cost_cny,
      errorMessage: row.error_message,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    };
  }
}
