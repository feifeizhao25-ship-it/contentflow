import fs from 'node:fs';
import path from 'node:path';
import { rejectSecretFields } from './compliance';
import type { AccountRecord } from './session-isolation';
import type { QueueTask } from './scheduler';

export interface HelperStoreData {
  accounts: AccountRecord[];
  activeAccountId: string | null;
  intervalMinutes: number;
  queue: QueueTask[];
  handoff: unknown | null;
}

const EMPTY: HelperStoreData = {
  accounts: [],
  activeAccountId: null,
  intervalMinutes: 15,
  queue: [],
  handoff: null,
};

export function loadStore(filePath: string): HelperStoreData {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as HelperStoreData;
    rejectSecretFields(raw);
    return {
      accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
      activeAccountId: raw.activeAccountId || null,
      intervalMinutes: Number(raw.intervalMinutes) || 15,
      queue: Array.isArray(raw.queue) ? raw.queue : [],
      handoff: raw.handoff ?? null,
    };
  } catch {
    return { ...EMPTY, accounts: [], queue: [] };
  }
}

export function saveStore(filePath: string, data: HelperStoreData): void {
  rejectSecretFields(data);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}
