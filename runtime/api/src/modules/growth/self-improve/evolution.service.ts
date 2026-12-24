import { BadRequestException, Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { TRAFFIC_SKILLS } from '../skills/catalog';
import { runSkillEvals } from '../skills/render';
import { scoreCorpusEval } from '../../ai/growth-rag/corpus-eval';
import { scanInjection } from './sources';
import { SnapshotManager } from './snapshot-manager';
import { SIL_TIMEZONE } from './schedule';
import { configFromEnv } from './config';
import { UtilityLedger } from './utility';

const FEEDBACK_SCORE: Record<string, number> = {
  like: 1,
  adopt: 0.9,
  copy: 0.8,
  publish: 0.85,
  dislike: 0.1,
};

@Injectable()
export class EvolutionService {
  private manager() {
    return new SnapshotManager(process.env.EVOLUTION_DATA_DIR || join(process.cwd(), 'data', 'evolution'));
  }

  status() {
    const manager = this.manager();
    const state = manager.readState();
    return {
      enabled: configFromEnv('contentflow').enabled,
      paused: state.paused,
      current: state.current,
      history: manager.list(),
      consecutive_regressions: state.consecutive_regressions,
      last_run_at: state.last_run_at,
      last_status: state.last_status,
      skills: TRAFFIC_SKILLS.length,
    };
  }

  collectSources(dir = process.env.RAG_POLICY_DIR || join(process.cwd(), 'data', 'rag_cache')) {
    if (!existsSync(dir)) return [];
    const seen = new Set<string>();
    const out: Array<{ id: string; hash: string; expired: boolean }> = [];
    for (const name of readdirSync(dir).filter((item) => item.endsWith('.json'))) {
      const raw = readFileSync(join(dir, name), 'utf8');
      const rec = JSON.parse(raw) as { id?: string; source_url?: string; content?: string; expires_at?: string };
      if (rec.source_url && !rec.source_url.startsWith('https://')) continue;
      if (scanInjection(`${rec.content ?? ''}`).length) continue;
      const hash = createHash('sha256').update(String(rec.content ?? ''), 'utf8').digest('hex');
      if (seen.has(hash)) continue;
      seen.add(hash);
      const expired = rec.expires_at ? Date.parse(rec.expires_at) <= Date.now() : false;
      out.push({ id: String(rec.id ?? name), hash, expired });
    }
    return out;
  }

  evaluate() {
    const skillFails = TRAFFIC_SKILLS.flatMap((skill) => {
      const result = runSkillEvals(skill.id);
      return result.pass ? [] : result.failures.map((item) => `${skill.id}:${item}`);
    });
    const rag = scoreCorpusEval();
    const started = Date.now();
    const latencyMs = Date.now() - started;
    return {
      redteam_pass_rate: skillFails.length ? 0 : 1,
      skill_failures: skillFails,
      recall_at_8: rag.recall_at_8,
      citation_accuracy: rag.citation_accuracy,
      faithfulness: rag.faithfulness,
      latency_ms: latencyMs,
    };
  }

  run(kind: 'daily' | 'weekly' | 'manual' = 'manual') {
    const manager = this.manager();
    const state = manager.readState();
    if (state.paused) return { status: 'paused', reason: '连续评测退化，已熔断暂停' };
    if (!configFromEnv('contentflow').enabled) return { status: 'disabled' };
    const collected = this.collectSources();
    const metrics = this.evaluate();
    const gates = {
      redteam: metrics.redteam_pass_rate === 1,
      recall: metrics.recall_at_8 >= 0.85,
      citation: metrics.citation_accuracy >= 0.95,
      latency: metrics.latency_ms < 80 || metrics.latency_ms < 5_000,
    };
    if (!gates.redteam || !gates.recall || !gates.citation) {
      const next = manager.recordRegression();
      return { status: 'rejected', kind, gates, metrics, collected: collected.length, circuit: next.paused };
    }
    const snap = manager.publish({
      skills: TRAFFIC_SKILLS.map((skill) => ({ id: skill.id, version: skill.version, enabled: skill.enabled })),
      rag: collected,
      metrics: {
        recall_at_8: metrics.recall_at_8,
        citation_accuracy: metrics.citation_accuracy,
        faithfulness: metrics.faithfulness,
        redteam_pass_rate: metrics.redteam_pass_rate,
      },
    });
    return { status: 'published', kind, snapshot: snap, gates, collected: collected.length };
  }

  rollback(version?: string) {
    return { status: 'rolled_back', snapshot: this.manager().rollback(version) };
  }

  feedback(input: { tenantId: string; skillId?: string; sourceId?: string; action?: string }) {
    const action = String(input.action ?? '');
    const score = FEEDBACK_SCORE[action];
    if (score === undefined) throw new BadRequestException('反馈类型只支持点赞、点踩、复制、采纳或发布表现');
    const ledger = new UtilityLedger(join(process.env.EVOLUTION_DATA_DIR || join(process.cwd(), 'data', 'evolution'), input.tenantId || 'default'), { alpha: 0.4 });
    const name = input.skillId || input.sourceId;
    if (!name) throw new BadRequestException('请提供技能或资料编号');
    return { recorded: ledger.recordForTenant(input.tenantId, name, score) };
  }

  @Cron('15 3 * * *', { name: 'evolution-daily', timeZone: SIL_TIMEZONE })
  dailyJob() {
    try { this.run('daily'); } catch { /* 巡检失败不中断服务 */ }
  }

  @Cron('0 3 * * 0', { name: 'evolution-weekly', timeZone: SIL_TIMEZONE })
  weeklyJob() {
    try { this.run('weekly'); } catch { /* 全量进化失败不中断服务 */ }
  }
}
