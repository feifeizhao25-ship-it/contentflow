import { sanitizeAuditDetail, toOperationAuditRow, writeOperationAudit } from './operation-audit';

describe('业务操作审计', () => {
  it('去掉口令、令牌和授权密文，保留动作', () => {
    const detail = sanitizeAuditDetail({
      password: 'should-not-store',
      access_token: 'should-not-store',
      auth_data_encrypted: 'cipher',
      platform: 'douyin',
      workspaceDeleted: true,
    });
    expect(detail).toEqual({ platform: 'douyin', workspaceDeleted: true });
    expect(JSON.stringify(detail)).not.toMatch(/should-not-store|cipher/);
  });

  it('写入时带上租户和操作者，没有审计表则跳过', async () => {
    const row = toOperationAuditRow({
      tenantId: 't1',
      actorId: 'u1',
      action: 'account.unbind',
      targetType: 'platform_account',
      targetId: 'a1',
      result: 'ok',
      detail: { platform: 'xhs' },
    });
    expect(row.tenant_id).toBe('t1');
    expect(row.user_id).toBe('u1');
    expect(row.details.result).toBe('ok');
    const create = jest.fn(async () => row);
    await writeOperationAudit({ activityLog: { create } }, {
      tenantId: 't1', actorId: 'u1', action: 'account.unbind', targetType: 'platform_account', targetId: 'a1', result: 'ok', detail: { platform: 'xhs', password: 'no' },
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(create.mock.calls[0][0])).not.toMatch(/password/);
    await expect(writeOperationAudit({}, {
      tenantId: 't1', action: 'account.erase', targetType: 'user', result: 'ok',
    })).resolves.toBeUndefined();
  });
});
