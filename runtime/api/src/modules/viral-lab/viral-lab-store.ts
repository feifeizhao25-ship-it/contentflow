import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { chinaDayStart } from '../../common/china-period';
import { VIRAL_LAB_SOURCE } from './viral-cost';
import type { ViralDiagnosisReport, ViralMetrics } from './viral-diagnose';

export interface ViralSourceContent {
  id: string;
  title: string;
  body: string;
}

export interface ViralSourcePublish {
  id: string;
  contentId: string;
  title: string;
  body: string;
  platform: string | null;
  metrics: ViralMetrics;
}

export interface ViralDiagnosisRecord {
  id: string;
  tenantId: string;
  userId: string;
  sourceKind: 'content' | 'publish' | 'paste';
  sourceContentId: string | null;
  sourcePublishTaskId: string | null;
  title: string;
  body: string;
  metrics: ViralMetrics | null;
  report: ViralDiagnosisReport;
  engine: 'rule' | 'model';
  costCny: number;
  createdAt: string;
}

export interface ViralReplicaRecord {
  id: string;
  tenantId: string;
  diagnosisId: string;
  platform: string;
  contentId: string;
  title: string;
  body: string;
  createdAt: string;
}

export interface ViralDraftInput {
  tenantId: string;
  userId: string;
  title: string;
  body: string;
  tags: string[];
  contentType: string;
  platform: string;
  diagnosisId: string;
  sourceContentId: string | null;
}

export interface ViralLabStore {
  listContents(tenantId: string): Promise<ViralSourceContent[]>;
  listPublished(tenantId: string): Promise<ViralSourcePublish[]>;
  getContent(tenantId: string, id: string): Promise<ViralSourceContent | null>;
  getPublished(tenantId: string, id: string): Promise<ViralSourcePublish | null>;
  saveDiagnosis(row: ViralDiagnosisRecord): Promise<void>;
  getDiagnosis(tenantId: string, id: string): Promise<ViralDiagnosisRecord | null>;
  listDiagnoses(tenantId: string): Promise<ViralDiagnosisRecord[]>;
  saveReplica(row: ViralReplicaRecord): Promise<void>;
  listReplicas(tenantId: string, diagnosisId: string): Promise<ViralReplicaRecord[]>;
  createDraft(input: ViralDraftInput): Promise<{ id: string }>;
  todayCostCny(tenantId: string, now: Date): Promise<number>;
  recordCost(entry: { tenantId: string; refId: string; cny: number; model: string }): Promise<void>;
}

function iso(value: Date | string | null | undefined): string {
  const date = value instanceof Date ? value : new Date(String(value || Date.now()));
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function metricsFromStats(stats: Array<{ views: number; likes: number; comments: number; saves: number; extra_metrics: unknown }> | undefined): ViralMetrics {
  const row = stats?.[0];
  if (!row) return {};
  const extra = row.extra_metrics && typeof row.extra_metrics === 'object' ? row.extra_metrics as Record<string, unknown> : {};
  const completion = Number(extra.completionRate);
  return {
    views: row.views,
    likes: row.likes,
    comments: row.comments,
    saves: row.saves,
    ...(Number.isFinite(completion) ? { completionRate: completion } : {}),
  };
}

export class MemoryViralLabStore implements ViralLabStore {
  contents: ViralSourceContent[] = [];
  published: ViralSourcePublish[] = [];
  diagnoses: ViralDiagnosisRecord[] = [];
  replicas: ViralReplicaRecord[] = [];
  drafts: ViralDraftInput[] = [];
  cost = 0;

  async listContents(): Promise<ViralSourceContent[]> {
    return this.contents;
  }

  async listPublished(): Promise<ViralSourcePublish[]> {
    return this.published;
  }

  async getContent(_tenantId: string, id: string): Promise<ViralSourceContent | null> {
    return this.contents.find((item) => item.id === id) ?? null;
  }

  async getPublished(_tenantId: string, id: string): Promise<ViralSourcePublish | null> {
    return this.published.find((item) => item.id === id) ?? null;
  }

  async saveDiagnosis(row: ViralDiagnosisRecord): Promise<void> {
    const index = this.diagnoses.findIndex((item) => item.id === row.id);
    if (index >= 0) this.diagnoses[index] = { ...row };
    else this.diagnoses.unshift({ ...row });
  }

  async getDiagnosis(tenantId: string, id: string): Promise<ViralDiagnosisRecord | null> {
    return this.diagnoses.find((item) => item.id === id && item.tenantId === tenantId) ?? null;
  }

  async listDiagnoses(tenantId: string): Promise<ViralDiagnosisRecord[]> {
    return this.diagnoses.filter((item) => item.tenantId === tenantId);
  }

  async saveReplica(row: ViralReplicaRecord): Promise<void> {
    this.replicas.unshift({ ...row });
  }

  async listReplicas(tenantId: string, diagnosisId: string): Promise<ViralReplicaRecord[]> {
    return this.replicas.filter((item) => item.tenantId === tenantId && item.diagnosisId === diagnosisId);
  }

  async createDraft(input: ViralDraftInput): Promise<{ id: string }> {
    this.drafts.push(input);
    return { id: `draft-${this.drafts.length}` };
  }

  async todayCostCny(): Promise<number> {
    return this.cost;
  }

  async recordCost(entry: { cny: number }): Promise<void> {
    this.cost += entry.cny;
  }
}

export class PrismaViralLabStore implements ViralLabStore {
  constructor(private readonly prisma: PrismaService) {}

  async listContents(tenantId: string): Promise<ViralSourceContent[]> {
    const rows = await this.prisma.content.findMany({
      where: { tenant_id: tenantId, status: { not: 'deleted' } },
      orderBy: { created_at: 'desc' },
      take: 40,
      select: { id: true, title: true, body: true },
    });
    return rows.map((row) => ({ id: row.id, title: row.title || '未命名内容', body: row.body || '' }));
  }

  async listPublished(tenantId: string): Promise<ViralSourcePublish[]> {
    const rows = await this.prisma.publishTask.findMany({
      where: { tenant_id: tenantId, status: { in: ['published', 'manual_done'] } },
      orderBy: { created_at: 'desc' },
      take: 40,
      include: {
        content: { select: { id: true, title: true, body: true } },
        content_stats: true,
        platform_account: { select: { platform: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      contentId: row.content_id,
      title: row.content?.title || '未命名已发布内容',
      body: row.content?.body || '',
      platform: row.platform_account?.platform ?? null,
      metrics: metricsFromStats(row.content_stats),
    }));
  }

  async getContent(tenantId: string, id: string): Promise<ViralSourceContent | null> {
    const row = await this.prisma.content.findFirst({
      where: { id, tenant_id: tenantId, status: { not: 'deleted' } },
      select: { id: true, title: true, body: true },
    });
    return row ? { id: row.id, title: row.title || '未命名内容', body: row.body || '' } : null;
  }

  async getPublished(tenantId: string, id: string): Promise<ViralSourcePublish | null> {
    const row = await this.prisma.publishTask.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        content: { select: { id: true, title: true, body: true } },
        content_stats: true,
        platform_account: { select: { platform: true } },
      },
    });
    if (!row) return null;
    return {
      id: row.id,
      contentId: row.content_id,
      title: row.content?.title || '未命名已发布内容',
      body: row.content?.body || '',
      platform: row.platform_account?.platform ?? null,
      metrics: metricsFromStats(row.content_stats),
    };
  }

  async saveDiagnosis(row: ViralDiagnosisRecord): Promise<void> {
    await this.prisma.viralDiagnosis.upsert({
      where: { id: row.id },
      create: {
        id: row.id,
        tenant_id: row.tenantId,
        user_id: row.userId,
        source_kind: row.sourceKind,
        source_content_id: row.sourceContentId,
        source_publish_task_id: row.sourcePublishTaskId,
        title: row.title,
        body: row.body,
        metrics: (row.metrics ?? {}) as never,
        report: row.report as never,
        engine: row.engine,
        cost_cny: row.costCny,
        created_at: new Date(row.createdAt),
      },
      update: {
        report: row.report as never,
        engine: row.engine,
        cost_cny: row.costCny,
      },
    });
  }

  async getDiagnosis(tenantId: string, id: string): Promise<ViralDiagnosisRecord | null> {
    const row = await this.prisma.viralDiagnosis.findFirst({ where: { id, tenant_id: tenantId } });
    return row ? this.toDiagnosis(row) : null;
  }

  async listDiagnoses(tenantId: string): Promise<ViralDiagnosisRecord[]> {
    const rows = await this.prisma.viralDiagnosis.findMany({
      where: { tenant_id: tenantId },
      orderBy: { created_at: 'desc' },
      take: 30,
    });
    return rows.map((row) => this.toDiagnosis(row));
  }

  async saveReplica(row: ViralReplicaRecord): Promise<void> {
    await this.prisma.viralReplica.create({
      data: {
        id: row.id,
        tenant_id: row.tenantId,
        diagnosis_id: row.diagnosisId,
        platform: row.platform,
        content_id: row.contentId,
        title: row.title,
        body: row.body,
        created_at: new Date(row.createdAt),
      },
    });
  }

  async listReplicas(tenantId: string, diagnosisId: string): Promise<ViralReplicaRecord[]> {
    const rows = await this.prisma.viralReplica.findMany({
      where: { tenant_id: tenantId, diagnosis_id: diagnosisId },
      orderBy: { created_at: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      diagnosisId: row.diagnosis_id,
      platform: row.platform,
      contentId: row.content_id,
      title: row.title,
      body: row.body,
      createdAt: iso(row.created_at),
    }));
  }

  async createDraft(input: ViralDraftInput): Promise<{ id: string }> {
    const row = await this.prisma.content.create({
      data: {
        tenant_id: input.tenantId,
        created_by: input.userId,
        title: input.title.slice(0, 80),
        body: input.body,
        content_type: input.contentType,
        media_urls: [],
        tags: input.tags,
        status: 'draft',
        source: 'ai',
        ai_params: {
          from: 'viral_lab',
          platform: input.platform,
          diagnosisId: input.diagnosisId,
          sourceContentId: input.sourceContentId,
        },
        ai_model: 'viral-lab-replica',
      },
    });
    return { id: row.id };
  }

  async todayCostCny(tenantId: string, now: Date): Promise<number> {
    const aggregate = await this.prisma.costLedger.aggregate({
      where: { tenant_id: tenantId, source: VIRAL_LAB_SOURCE, created_at: { gte: chinaDayStart(now) } },
      _sum: { cost_est_cny: true },
    });
    return Number(aggregate._sum.cost_est_cny || 0);
  }

  async recordCost(entry: { tenantId: string; refId: string; cny: number; model: string }): Promise<void> {
    if (!(entry.cny > 0)) return;
    await this.prisma.costLedger.create({
      data: {
        id: randomUUID(),
        tenant_id: entry.tenantId,
        source: VIRAL_LAB_SOURCE,
        tokens_used: 0,
        cost_est_usd: 0,
        cost_est_cny: entry.cny,
        model_name: entry.model,
        ref_id: entry.refId,
      },
    });
  }

  private toDiagnosis(row: {
    id: string;
    tenant_id: string;
    user_id: string;
    source_kind: string;
    source_content_id: string | null;
    source_publish_task_id: string | null;
    title: string;
    body: string;
    metrics: unknown;
    report: unknown;
    engine: string;
    cost_cny: number;
    created_at: Date;
  }): ViralDiagnosisRecord {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      sourceKind: row.source_kind === 'content' || row.source_kind === 'publish' ? row.source_kind : 'paste',
      sourceContentId: row.source_content_id,
      sourcePublishTaskId: row.source_publish_task_id,
      title: row.title,
      body: row.body,
      metrics: (row.metrics as ViralMetrics) || null,
      report: row.report as ViralDiagnosisReport,
      engine: row.engine === 'model' ? 'model' : 'rule',
      costCny: row.cost_cny,
      createdAt: iso(row.created_at),
    };
  }
}
