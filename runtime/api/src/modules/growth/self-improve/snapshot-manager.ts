import { createHash } from 'crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';

export interface EvolutionSnapshot {
  version: string;
  created_at: string;
  skills_hash: string;
  rag_hash: string;
  metrics: Record<string, number>;
  previous?: string | null;
}

export interface EvolutionState {
  current: string | null;
  paused: boolean;
  consecutive_regressions: number;
  history: string[];
  last_run_at: string | null;
  last_status: string | null;
}

const EMPTY: EvolutionState = { current: null, paused: false, consecutive_regressions: 0, history: [], last_run_at: null, last_status: null };

function atomicWrite(file: string, contents: string) {
  mkdirSync(join(file, '..'), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, contents, 'utf8');
  renameSync(tmp, file);
}

export class SnapshotManager {
  constructor(private readonly root: string) {}

  snapshotsDir() {
    return join(this.root, 'snapshots');
  }

  currentFile() {
    return join(this.root, 'current.json');
  }

  stateFile() {
    return join(this.root, 'state.json');
  }

  readState(): EvolutionState {
    if (!existsSync(this.stateFile())) return { ...EMPTY };
    try {
      return { ...EMPTY, ...JSON.parse(readFileSync(this.stateFile(), 'utf8')) };
    } catch {
      return { ...EMPTY };
    }
  }

  writeState(state: EvolutionState) {
    atomicWrite(this.stateFile(), JSON.stringify(state, null, 2));
  }

  hashOf(value: unknown): string {
    return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
  }

  publish(input: { skills: unknown; rag: unknown; metrics: Record<string, number>; now?: Date }): EvolutionSnapshot {
    const now = input.now ?? new Date();
    const version = `v${now.getTime()}`;
    const dir = join(this.snapshotsDir(), version);
    mkdirSync(dir, { recursive: true });
    atomicWrite(join(dir, 'skills.json'), JSON.stringify(input.skills, null, 2));
    atomicWrite(join(dir, 'rag.json'), JSON.stringify(input.rag, null, 2));
    const state = this.readState();
    const snap: EvolutionSnapshot = {
      version,
      created_at: now.toISOString(),
      skills_hash: this.hashOf(input.skills),
      rag_hash: this.hashOf(input.rag),
      metrics: input.metrics,
      previous: state.current,
    };
    atomicWrite(join(dir, 'manifest.json'), JSON.stringify(snap, null, 2));
    atomicWrite(this.currentFile(), JSON.stringify({ version, switched_at: now.toISOString() }, null, 2));
    this.writeState({
      ...state,
      current: version,
      paused: false,
      consecutive_regressions: 0,
      history: [...state.history, version].slice(-20),
      last_run_at: now.toISOString(),
      last_status: 'published',
    });
    return snap;
  }

  rollback(version?: string): EvolutionSnapshot {
    const state = this.readState();
    const target = version || state.history.filter((item) => item !== state.current).slice(-1)[0];
    if (!target) throw new Error('没有可回滚的历史快照');
    const manifest = join(this.snapshotsDir(), target, 'manifest.json');
    if (!existsSync(manifest)) throw new Error('目标快照不存在');
    const snap = JSON.parse(readFileSync(manifest, 'utf8')) as EvolutionSnapshot;
    atomicWrite(this.currentFile(), JSON.stringify({ version: target, switched_at: new Date().toISOString(), rolled_back: true }, null, 2));
    this.writeState({ ...state, current: target, last_status: 'rolled_back', last_run_at: new Date().toISOString() });
    return snap;
  }

  recordRegression(now = new Date()): EvolutionState {
    const state = this.readState();
    const consecutive = state.consecutive_regressions + 1;
    const paused = consecutive >= 2;
    const next = { ...state, consecutive_regressions: consecutive, paused, last_run_at: now.toISOString(), last_status: paused ? 'circuit_open' : 'regressed' };
    this.writeState(next);
    return next;
  }

  list(): string[] {
    if (!existsSync(this.snapshotsDir())) return [];
    return readdirSync(this.snapshotsDir()).filter((name) => name.startsWith('v')).sort();
  }
}
