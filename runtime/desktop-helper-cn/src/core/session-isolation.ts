import { rejectSecretFields } from './compliance';
import { isCorePlatform, platformName } from './platforms';

export interface AccountRecord {
  id: string;
  name: string;
  group: string;
  platforms: string[];
  createdAt: string;
}

export interface IsolatedSession {
  partition: string;
  accountId: string;
}

export type PartitionFactory = (partition: string) => IsolatedSession;

const ACCOUNT_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export function normalizeAccountId(raw: string): string {
  const id = String(raw || '').trim();
  if (!ACCOUNT_ID.test(id)) {
    throw new Error('账号编号只能包含字母、数字、下划线和短横线');
  }
  return id;
}

/** 每个账号使用独立持久化分区，本地存储与浏览器上下文互不共用。 */
export function partitionForAccount(accountId: string): string {
  return `persist:account-${normalizeAccountId(accountId)}`;
}

export function defaultPartitionFactory(partition: string): IsolatedSession {
  return { partition, accountId: partition.replace(/^persist:account-/, '') };
}

export class SessionIsolationEngine {
  private readonly accounts = new Map<string, AccountRecord>();
  private readonly sessions = new Map<string, IsolatedSession>();
  private activeAccountId: string | null = null;

  constructor(private readonly fromPartition: PartitionFactory = defaultPartitionFactory) {}

  listAccounts(): AccountRecord[] {
    return [...this.accounts.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }

  listGroups(): string[] {
    return [...new Set(this.listAccounts().map((item) => item.group).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'zh-CN'),
    );
  }

  getAccount(accountId: string): AccountRecord {
    const account = this.accounts.get(normalizeAccountId(accountId));
    if (!account) throw new Error('找不到这个账号，请先添加');
    return account;
  }

  addAccount(input: { id: string; name: string; group?: string; platforms?: string[] }): AccountRecord {
    rejectSecretFields(input);
    const id = normalizeAccountId(input.id);
    if (this.accounts.has(id)) throw new Error('这个账号编号已经存在');
    const name = String(input.name || '').trim();
    if (!name) throw new Error('请填写账号名称');
    const platforms = (input.platforms || []).map((item) => String(item || '').trim()).filter(Boolean);
    for (const platform of platforms) {
      if (!isCorePlatform(platform)) throw new Error(`暂不支持平台标签：${platformName(platform)}`);
    }
    const record: AccountRecord = {
      id,
      name,
      group: String(input.group || '默认分组').trim() || '默认分组',
      platforms,
      createdAt: new Date().toISOString(),
    };
    this.accounts.set(id, record);
    this.ensureSession(id);
    return record;
  }

  updateAccount(accountId: string, patch: { name?: string; group?: string; platforms?: string[] }): AccountRecord {
    rejectSecretFields(patch);
    const current = this.getAccount(accountId);
    const next: AccountRecord = {
      ...current,
      name: patch.name != null ? String(patch.name).trim() || current.name : current.name,
      group: patch.group != null ? String(patch.group).trim() || current.group : current.group,
      platforms: patch.platforms
        ? patch.platforms.map((item) => String(item || '').trim()).filter((item) => {
            if (!isCorePlatform(item)) throw new Error(`暂不支持平台标签：${platformName(item)}`);
            return true;
          })
        : current.platforms,
    };
    this.accounts.set(current.id, next);
    return next;
  }

  removeAccount(accountId: string): void {
    const id = normalizeAccountId(accountId);
    this.accounts.delete(id);
    this.sessions.delete(id);
    if (this.activeAccountId === id) this.activeAccountId = null;
  }

  ensureSession(accountId: string): IsolatedSession {
    const id = normalizeAccountId(accountId);
    const existing = this.sessions.get(id);
    if (existing) return existing;
    const partition = partitionForAccount(id);
    const session = this.fromPartition(partition);
    if (session.partition !== partition) {
      throw new Error('会话分区与账号不匹配，已停止打开窗口');
    }
    this.sessions.set(id, session);
    return session;
  }

  switchAccount(accountId: string): { account: AccountRecord; session: IsolatedSession } {
    const account = this.getAccount(accountId);
    const session = this.ensureSession(account.id);
    this.activeAccountId = account.id;
    return { account, session };
  }

  getActive(): { account: AccountRecord; session: IsolatedSession } | null {
    if (!this.activeAccountId) return null;
    return this.switchAccount(this.activeAccountId);
  }

  accountsByGroup(group: string): AccountRecord[] {
    return this.listAccounts().filter((item) => item.group === group);
  }

  accountsByPlatform(platform: string): AccountRecord[] {
    return this.listAccounts().filter((item) => item.platforms.includes(platform));
  }

  snapshot(): { accounts: AccountRecord[]; activeAccountId: string | null } {
    return { accounts: this.listAccounts(), activeAccountId: this.activeAccountId };
  }

  restore(snapshot: { accounts?: AccountRecord[]; activeAccountId?: string | null }): void {
    this.accounts.clear();
    this.sessions.clear();
    for (const item of snapshot.accounts || []) {
      rejectSecretFields(item);
      this.addAccount(item);
    }
    if (snapshot.activeAccountId && this.accounts.has(snapshot.activeAccountId)) {
      this.activeAccountId = snapshot.activeAccountId;
    }
  }
}
