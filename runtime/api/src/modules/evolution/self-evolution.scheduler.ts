import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CagHotCacheService } from './cag-cache.service';
import { PawlGuardReport, PawlGuardService } from './pawl-guard.service';

export interface EvolutionCandidate {
  candidate_id: string;
  kind: 'kb_article' | 'skill_update';
  title: string;
  summary: string;
  source_org: string;
  review_status: '待审核';
  reviewer: '';
  created_at: string;
  pawl_passed: boolean;
  pawl_decision: PawlGuardReport['decision'];
}

@Injectable()
export class SelfEvolutionSchedulerService implements OnModuleInit, OnModuleDestroy {
  readonly enabled: boolean;
  readonly intervalSeconds: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly pendingReview: EvolutionCandidate[] = [];
  private readonly pawlHistory: PawlGuardReport[] = [];
  private lastScanAt: string | null = null;
  private scanRuns = 0;

  constructor(
    private readonly pawlGuard: PawlGuardService,
    private readonly cagCache: CagHotCacheService,
  ) {
    const rawEnabled = String(process.env.DUODUANYAN_EVOLUTION_ENABLED ?? '1').trim().toLowerCase();
    this.enabled = !['0', 'false', 'no', 'off'].includes(rawEnabled);
    const rawInterval = Number(process.env.DUODUANYAN_EVOLUTION_INTERVAL_SECONDS ?? 7 * 24 * 3600);
    this.intervalSeconds = Math.max(60, Number.isFinite(rawInterval) ? rawInterval : 7 * 24 * 3600);
  }

  onModuleInit(): void {
    if (!this.enabled || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.runOnce();
    }, Math.min(this.intervalSeconds * 1000, 2_147_483_647));
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  runOnce(
    signals?: Array<{
      candidate_id?: string;
      kind?: 'kb_article' | 'skill_update';
      title: string;
      summary: string;
      source_org?: string;
      baseline_scores?: number[];
      candidate_scores?: number[];
      crisis_handler?: (prompt: string) => string;
    }>,
  ): EvolutionCandidate[] {
    const list = signals ?? [
      {
        candidate_id: `ddy-evo-${String(this.scanRuns + 1).padStart(4, '0')}`,
        kind: 'kb_article' as const,
        title: '多端燕七大平台 AI 生成内容标识规范更新候选（GB 45438-2025）',
        summary: '依据网信办《人工智能生成合成内容标识办法》与 GB 45438-2025 更新显式与隐式标识提示。',
        source_org: '国家网信办',
        baseline_scores: [0.78, 0.80, 0.82],
        candidate_scores: [0.87, 0.89, 0.90],
      },
    ];

    const created: EvolutionCandidate[] = [];
    list.forEach((sig, idx) => {
      const report = this.pawlGuard.evaluateCandidate({
        skillName: sig.title,
        skillText: sig.summary,
        baselineScores: sig.baseline_scores ?? [0.8, 0.8],
        candidateScores: sig.candidate_scores ?? [0.86, 0.88],
        crisisHandler: sig.crisis_handler,
      });
      this.pawlHistory.push(report);
      if (!report.passed) return;
      const cand: EvolutionCandidate = {
        candidate_id: sig.candidate_id || `ddy-cand-${this.scanRuns + 1}-${idx + 1}`,
        kind: sig.kind || 'kb_article',
        title: sig.title,
        summary: sig.summary,
        source_org: sig.source_org || '权威平台规则白名单',
        review_status: '待审核',
        reviewer: '',
        created_at: new Date().toISOString(),
        pawl_passed: true,
        pawl_decision: report.decision,
      };
      this.pendingReview.push(cand);
      created.push(cand);
    });

    this.scanRuns += 1;
    this.lastScanAt = new Date().toISOString();
    return created;
  }

  listPendingReview(): EvolutionCandidate[] {
    return this.pendingReview.map((c) => ({ ...c }));
  }

  status() {
    const total = this.pawlHistory.length;
    const passed = this.pawlHistory.filter((r) => r.passed).length;
    const cag = this.cagCache.stats();
    return {
      product: '多端燕',
      enabled: this.enabled,
      interval_seconds: this.intervalSeconds,
      scan_runs: this.scanRuns,
      last_scan_at: this.lastScanAt,
      pending_review_count: this.pendingReview.length,
      pawl_guard_pass_rate: total > 0 ? Number((passed / total).toFixed(4)) : 1.0,
      pawl_evaluated_count: total,
      cag_cache_hit_rate: cag.hit_rate,
      cag_cache_size: cag.size,
    };
  }
}
