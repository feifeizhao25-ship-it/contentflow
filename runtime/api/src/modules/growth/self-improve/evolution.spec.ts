import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { EvolutionService } from './evolution.service';
import { SnapshotManager } from './snapshot-manager';
import { UtilityLedger } from './utility';

describe('自进化快照与反馈飞轮', () => {
  it('通过门禁后原子写入快照，并可回滚', () => {
    const dir = mkdtempSync(join(tmpdir(), 'evo-'));
    const manager = new SnapshotManager(dir);
    const first = manager.publish({ skills: [{ id: 'a' }], rag: [{ id: 'r' }], metrics: { recall_at_8: 1 }, now: new Date('2026-12-24T03:00:00Z') });
    const second = manager.publish({ skills: [{ id: 'b' }], rag: [{ id: 'r' }], metrics: { recall_at_8: 1 }, now: new Date('2026-12-24T04:00:00Z') });
    expect(manager.readState().current).toBe(second.version);
    const rolled = manager.rollback(first.version);
    expect(rolled.version).toBe(first.version);
    expect(manager.readState().current).toBe(first.version);
  });

  it('连续两次退化会熔断暂停', () => {
    const dir = mkdtempSync(join(tmpdir(), 'evo-'));
    const manager = new SnapshotManager(dir);
    expect(manager.recordRegression().paused).toBe(false);
    expect(manager.recordRegression().paused).toBe(true);
  });

  it('反馈按租户写入效用账本，EMA α=0.4', () => {
    const dir = mkdtempSync(join(tmpdir(), 'evo-'));
    process.env.EVOLUTION_DATA_DIR = dir;
    const svc = new EvolutionService();
    svc.feedback({ tenantId: 't1', skillId: 'cn-hook-diagnosis', action: 'like' });
    svc.feedback({ tenantId: 't1', skillId: 'cn-hook-diagnosis', action: 'dislike' });
    const ledger = new UtilityLedger(join(dir, 't1'), { alpha: 0.4 });
    expect(ledger.get('cn-hook-diagnosis').n).toBe(2);
    expect(ledger.utilityForTenant('t1', 'cn-hook-diagnosis')).toBeGreaterThan(0);
  });
});
