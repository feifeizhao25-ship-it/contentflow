import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { SIL_TIMEZONE } from '../self-improve/schedule';
import { AutoEvolutionStore } from './auto-evolution.store';
import {
  clusterLowScoreLogs,
  collectWhitelist,
  offlineEval,
  semanticChunks,
  skillMinDiff,
  touchesLockedRules,
} from './auto-evolution.pipeline';
import { EvolutionDraft, EvolutionRunResult } from './auto-evolution.types';

@Injectable()
export class AutoEvolutionService {
  private store() {
    return new AutoEvolutionStore(process.env.AUTO_EVOLUTION_DIR || join(process.cwd(), 'data', 'auto-evolution'));
  }

  status() {
    const store = this.store();
    const state = store.read();
    return {
      current_version: state.current_version,
      pending_review: store.list('pending_review').length,
      rejected_by_eval: store.list('rejected_by_eval').length,
      approved: store.list('approved').length,
    };
  }

  list(status?: EvolutionDraft['status']) {
    return { items: this.store().list(status) };
  }

  run(kind: 'weekly' | 'manual' = 'manual', input?: {
    sources?: Array<{ id?: string; source_url?: string; content?: string }>;
    logs?: Array<{ score?: number; text?: string; phone?: string }>;
    skills?: Array<{ id: string; body: string }>;
  }): EvolutionRunResult {
    const ragDir = process.env.RAG_POLICY_DIR || join(process.cwd(), 'data', 'rag_cache');
    const diskSources = input?.sources ?? this.readRagCache(ragDir);
    const collected = collectWhitelist(diskSources);
    const clustered = clusterLowScoreLogs(input?.logs ?? []);
    const drafts: EvolutionDraft[] = [];
    const now = new Date().toISOString();

    for (const source of collected) {
      for (const chunk of semanticChunks(source.text)) {
        if (touchesLockedRules(chunk)) continue;
        drafts.push(this.makeDraft('rag', source.id, chunk, now));
      }
    }
    for (const note of clustered) {
      if (touchesLockedRules(note)) continue;
      drafts.push(this.makeDraft('rag', 'low-score-log', note, now));
    }
    for (const skill of input?.skills ?? []) {
      if (touchesLockedRules(skill.body, skill.id)) continue;
      const next = `${skill.body.trim()}\n\n补充：输出按钩子、正文、平台、合规、下一步五段组织。`;
      drafts.push({
        ...this.makeDraft('skill', skill.id, next, now),
        diff: skillMinDiff(skill.body, next),
      });
    }

    this.store().enqueue(drafts);
    return {
      run_id: randomUUID(),
      kind,
      collected: collected.length,
      drafts,
      pending_review: drafts.filter((item) => item.status === 'pending_review').length,
      rejected_by_eval: drafts.filter((item) => item.status === 'rejected_by_eval').length,
    };
  }

  approve(id: string) {
    const item = this.store().approve(id);
    if (!item) return { ok: false, reason: '只能发布待审核且评测通过的草案' };
    return { ok: true, item, published_at: new Date().toISOString() };
  }

  rollback(version?: string) {
    const snap = this.store().rollback(version);
    return snap ? { ok: true, version: snap.version } : { ok: false, reason: '没有可回滚的版本' };
  }

  @Cron(process.env.AUTO_EVOLUTION_CRON || '0 3 * * 0', { name: 'auto-evolution-weekly', timeZone: SIL_TIMEZONE })
  weeklyJob() {
    try { this.run('weekly'); } catch { /* 定时失败不中断服务 */ }
  }

  private makeDraft(kind: 'rag' | 'skill', title: string, body: string, created_at: string): EvolutionDraft {
    const evalResult = offlineEval({ body, kind });
    return {
      id: randomUUID(),
      kind,
      title,
      body,
      status: evalResult.passed ? 'pending_review' : 'rejected_by_eval',
      created_at,
      eval: evalResult,
      version: 'draft',
    };
  }

  private readRagCache(dir: string) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((name) => name.endsWith('.json')).flatMap((name) => {
      try {
        const rec = JSON.parse(readFileSync(join(dir, name), 'utf8')) as { id?: string; source_url?: string; content?: string };
        return [rec];
      } catch {
        return [];
      }
    });
  }
}
