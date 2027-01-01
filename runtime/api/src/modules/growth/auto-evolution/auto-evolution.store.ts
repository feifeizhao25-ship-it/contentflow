import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { EvolutionDraft } from './auto-evolution.types';

interface StoreShape {
  current_version: string | null;
  history: Array<{ version: string; items: EvolutionDraft[]; published_at: string }>;
  queue: EvolutionDraft[];
}

export class AutoEvolutionStore {
  constructor(private readonly dir: string) {
    mkdirSync(this.dir, { recursive: true });
  }

  private file() {
    return join(this.dir, 'queue.json');
  }

  read(): StoreShape {
    if (!existsSync(this.file())) return { current_version: null, history: [], queue: [] };
    return JSON.parse(readFileSync(this.file(), 'utf8')) as StoreShape;
  }

  write(state: StoreShape) {
    writeFileSync(this.file(), JSON.stringify(state, null, 2));
  }

  enqueue(items: EvolutionDraft[]) {
    const state = this.read();
    state.queue.push(...items);
    this.write(state);
    return state.queue;
  }

  list(status?: EvolutionDraft['status']) {
    const queue = this.read().queue;
    return status ? queue.filter((item) => item.status === status) : queue;
  }

  approve(id: string): EvolutionDraft | null {
    const state = this.read();
    const item = state.queue.find((row) => row.id === id);
    if (!item || item.status !== 'pending_review') return null;
    item.status = 'approved';
    const version = `v-${Date.now()}`;
    state.history.push({ version, items: [{ ...item }], published_at: new Date().toISOString() });
    state.current_version = version;
    this.write(state);
    return item;
  }

  rollback(version?: string) {
    const state = this.read();
    if (!state.history.length) return null;
    const target = version
      ? state.history.find((item) => item.version === version)
      : state.history[state.history.length - 2] ?? state.history[0];
    if (!target) return null;
    state.current_version = target.version;
    for (const item of state.queue) {
      if (item.status === 'approved') item.status = 'rolled_back';
    }
    this.write(state);
    return target;
  }
}
