import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { localAiStubEnabled } from '../ai/local-ai-stub';
import { resolveFenfaxiaKeys } from '../ai/domestic-model-router';
import {
  VIRAL_LAB_QUOTA_MESSAGE,
  estimateDiagnoseCostCny,
  estimateReplicaCostCny,
  viralLabDailyCapCny,
  viralLabQuotaExceeded,
} from './viral-cost';
import {
  MODEL_ENGINE_LABEL,
  RULE_ENGINE_LABEL,
  diagnoseViralContent,
  isViralLabPlatform,
  mergeModelDiagnosis,
  type ViralDiagnosisReport,
  type ViralLabPlatform,
  type ViralMetrics,
} from './viral-diagnose';
import { replicaDraftsForPlatforms } from './viral-replica';
import { MemoryViralLabStore, type ViralDiagnosisRecord, type ViralLabStore } from './viral-lab-store';

export interface ViralLabRuntime {
  env?: Record<string, string | undefined>;
  now?: () => Date;
  generateText?: (prompt: string) => Promise<string>;
}

export interface DiagnoseInput {
  contentId?: string;
  publishTaskId?: string;
  title?: string;
  body?: string;
  metrics?: ViralMetrics | null;
}

function fail(message: string, status = HttpStatus.BAD_REQUEST): never {
  throw new HttpException({ message, error: 'VIRAL_LAB_REJECTED' }, status);
}

function present(row: ViralDiagnosisRecord, replicas: Array<{ id: string; platform: string; contentId: string; title: string }> = []) {
  return {
    id: row.id,
    sourceKind: row.sourceKind,
    sourceContentId: row.sourceContentId,
    sourcePublishTaskId: row.sourcePublishTaskId,
    title: row.title,
    body: row.body,
    metrics: row.metrics,
    report: row.report,
    engine: row.engine,
    engineLabel: row.report.engineLabel,
    costCny: row.costCny,
    createdAt: row.createdAt,
    replicas,
    lineage: {
      source: row.sourceKind === 'paste' ? '粘贴文本' : row.sourceKind === 'publish' ? '已发布记录' : '内容库作品',
      diagnosisId: row.id,
      replicaDraftIds: replicas.map((item) => item.contentId),
    },
  };
}

@Injectable()
export class ViralLabService {
  constructor(
    private readonly store: ViralLabStore = new MemoryViralLabStore(),
    private readonly runtime: ViralLabRuntime = {},
  ) {}

  capabilities() {
    const env = this.env();
    const modelReady = this.modelAvailable();
    return {
      modelConfigured: modelReady,
      engineLabel: modelReady ? MODEL_ENGINE_LABEL : RULE_ENGINE_LABEL,
      offlineFallback: true,
      dailyCapCny: viralLabDailyCapCny(env),
      platforms: [
        { id: 'xhs', label: '小红书图文' },
        { id: 'douyin', label: '抖音口播' },
        { id: 'wechat_mp', label: '公众号长文' },
        { id: 'bilibili', label: 'B站脚本' },
        { id: 'kuaishou', label: '快手短文案' },
        { id: 'weixin', label: '视频号' },
        { id: 'zhihu', label: '知乎回答' },
      ],
      notice: modelReady
        ? '已配置境内模型。模型不可用时会自动改用规则引擎离线分析，并标明来源。'
        : '当前未配置外部付费大模型，诊断和复刻走规则引擎离线分析，不产生模型费用。',
    };
  }

  async sources(tenantId: string) {
    const [contents, published] = await Promise.all([
      this.store.listContents(tenantId),
      this.store.listPublished(tenantId),
    ]);
    return { contents, published };
  }

  async list(tenantId: string) {
    const rows = await this.store.listDiagnoses(tenantId);
    return { reports: rows.map((row) => present(row)) };
  }

  async get(tenantId: string, id: string) {
    const row = await this.store.getDiagnosis(tenantId, id);
    if (!row) fail('没有找到这条诊断记录', HttpStatus.NOT_FOUND);
    const replicas = await this.store.listReplicas(tenantId, id);
    return present(row, replicas.map((item) => ({
      id: item.id,
      platform: item.platform,
      contentId: item.contentId,
      title: item.title,
    })));
  }

  async diagnose(tenantId: string, userId: string, input: DiagnoseInput) {
    const resolved = await this.resolveSource(tenantId, input);
    const usesModel = this.modelAvailable();
    const cost = estimateDiagnoseCostCny(usesModel, this.env());
    await this.assertQuota(tenantId, cost.totalCny);

    let report = diagnoseViralContent({
      title: resolved.title,
      body: resolved.body,
      metrics: resolved.metrics,
    });
    if (usesModel) {
      report = await this.tryModelDiagnose(report, resolved.title, resolved.body);
    }

    const charged = report.engine === 'model' ? cost.totalCny : 0;
    const row: ViralDiagnosisRecord = {
      id: randomUUID(),
      tenantId,
      userId,
      sourceKind: resolved.sourceKind,
      sourceContentId: resolved.sourceContentId,
      sourcePublishTaskId: resolved.sourcePublishTaskId,
      title: resolved.title,
      body: resolved.body,
      metrics: resolved.metrics,
      report,
      engine: report.engine,
      costCny: charged,
      createdAt: this.now().toISOString(),
    };
    await this.store.saveDiagnosis(row);
    if (charged > 0) {
      await this.store.recordCost({ tenantId, refId: row.id, cny: charged, model: 'viral-lab-diagnose' });
    }
    return present(row);
  }

  async replica(tenantId: string, userId: string, diagnosisId: string, platforms: string[]) {
    const row = await this.store.getDiagnosis(tenantId, diagnosisId);
    if (!row) fail('没有找到这条诊断记录', HttpStatus.NOT_FOUND);
    const selected = [...new Set((platforms || []).map((item) => String(item).trim()).filter(Boolean))];
    if (!selected.length) fail('请至少选择一个目标平台');
    const invalid = selected.filter((item) => !isViralLabPlatform(item));
    if (invalid.length) fail('目标平台只支持小红书、抖音、公众号、B 站、快手、视频号和知乎');
    const chosen = selected as ViralLabPlatform[];

    const usesModel = this.modelAvailable() && row.engine === 'model';
    const cost = estimateReplicaCostCny(chosen.length, usesModel, this.env());
    await this.assertQuota(tenantId, cost.totalCny);

    const drafts = replicaDraftsForPlatforms(chosen, row.title, row.body, row.report);
    const created = [];
    for (const draft of drafts) {
      const saved = await this.store.createDraft({
        tenantId,
        userId,
        title: draft.title,
        body: draft.body,
        tags: draft.tags,
        contentType: draft.contentType,
        platform: draft.platform,
        diagnosisId: row.id,
        sourceContentId: row.sourceContentId,
      });
      const replica = {
        id: randomUUID(),
        tenantId,
        diagnosisId: row.id,
        platform: draft.platform,
        contentId: saved.id,
        title: draft.title,
        body: draft.body,
        createdAt: this.now().toISOString(),
      };
      await this.store.saveReplica(replica);
      created.push({
        id: replica.id,
        platform: draft.platform,
        platformLabel: draft.platformLabel,
        contentId: saved.id,
        title: draft.title,
        editPath: `/studio?contentId=${encodeURIComponent(saved.id)}`,
        libraryPath: '/contents',
        publishPath: '/publish',
      });
    }
    if (cost.totalCny > 0) {
      await this.store.recordCost({ tenantId, refId: row.id, cny: cost.totalCny, model: 'viral-lab-replica' });
    }
    return {
      diagnosisId: row.id,
      drafts: created,
      lineage: {
        sourceContentId: row.sourceContentId,
        sourcePublishTaskId: row.sourcePublishTaskId,
        diagnosisId: row.id,
        replicaDraftIds: created.map((item) => item.contentId),
      },
      notice: '复刻结果已写入内容库草稿箱。请人工确认后再发布，系统不会自动发到任何平台。',
    };
  }

  private async resolveSource(tenantId: string, input: DiagnoseInput) {
    if (input.publishTaskId) {
      const published = await this.store.getPublished(tenantId, String(input.publishTaskId));
      if (!published) fail('没有找到这条已发布记录');
      return {
        sourceKind: 'publish' as const,
        sourceContentId: published.contentId,
        sourcePublishTaskId: published.id,
        title: published.title,
        body: published.body,
        metrics: { ...published.metrics, ...(input.metrics || {}) },
      };
    }
    if (input.contentId) {
      const content = await this.store.getContent(tenantId, String(input.contentId));
      if (!content) fail('没有找到这条内容库作品');
      return {
        sourceKind: 'content' as const,
        sourceContentId: content.id,
        sourcePublishTaskId: null,
        title: content.title,
        body: content.body,
        metrics: input.metrics ?? null,
      };
    }
    const title = String(input.title ?? '').trim();
    const body = String(input.body ?? '').trim();
    if (!title && !body) fail('请选择内容库作品、已发布记录，或粘贴标题和正文');
    if ((title + body).replace(/\s+/g, '').length < 8) fail('标题和正文太短，请补充后再诊断');
    return {
      sourceKind: 'paste' as const,
      sourceContentId: null,
      sourcePublishTaskId: null,
      title: title || body.slice(0, 18),
      body: body || title,
      metrics: input.metrics ?? null,
    };
  }

  private async tryModelDiagnose(base: ViralDiagnosisReport, title: string, body: string): Promise<ViralDiagnosisReport> {
    if (!this.runtime.generateText) return { ...base, engineLabel: `${RULE_ENGINE_LABEL}（模型未接入，已降级）` };
    try {
      const raw = await this.runtime.generateText(
        [
          '请根据下面文案给出爆款诊断 JSON，字段只用 overallScore、hookScore、titleScore、structureScore、actions。',
          '分数用 0 到 100 的整数。actions 给 3 到 5 条中文建议。不要输出英文句子。',
          `标题：${title}`,
          `正文：${body}`,
        ].join('\n'),
      );
      const parsed = JSON.parse(String(raw).replace(/^```json\s*|\s*```$/g, ''));
      if (!parsed || typeof parsed !== 'object') return { ...base, engineLabel: `${RULE_ENGINE_LABEL}（模型结果无法解析，已降级）` };
      return mergeModelDiagnosis(base, parsed);
    } catch {
      return { ...base, engine: 'rule', engineLabel: `${RULE_ENGINE_LABEL}（模型暂不可用，已降级）` };
    }
  }

  private async assertQuota(tenantId: string, addCny: number) {
    if (!(addCny > 0)) return;
    const spent = await this.store.todayCostCny(tenantId, this.now());
    if (viralLabQuotaExceeded(spent, addCny, this.env())) {
      throw new HttpException({ message: VIRAL_LAB_QUOTA_MESSAGE, error: 'VIRAL_LAB_QUOTA' }, HttpStatus.PAYMENT_REQUIRED);
    }
  }

  private modelAvailable(): boolean {
    const env = this.env();
    if (String(env.NODE_ENV ?? '') === 'test') return false;
    if (localAiStubEnabled(env)) return false;
    const keys = resolveFenfaxiaKeys(env);
    return Boolean(keys.deepseek || keys.dashscope);
  }

  private env(): Record<string, string | undefined> {
    return this.runtime.env ?? process.env;
  }

  private now(): Date {
    return this.runtime.now ? this.runtime.now() : new Date();
  }
}
