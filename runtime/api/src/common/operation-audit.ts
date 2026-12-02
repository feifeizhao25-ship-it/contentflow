/**
 * 业务操作审计。只记动作、对象和结果，不记口令、令牌、授权密文或支付链接。
 */

const SECRET_KEY = /password|token|secret|authorization|cookie|credential|api[_-]?key|encrypted|cipher/i;

export interface OperationAuditEvent {
  tenantId: string;
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  result: 'ok' | 'denied';
  detail?: Record<string, unknown> | null;
}

export interface OperationAuditRow {
  tenant_id: string;
  user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, string | number | boolean | null>;
}

export function sanitizeAuditDetail(detail: Record<string, unknown> | null | undefined): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(detail ?? {})) {
    if (SECRET_KEY.test(key)) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 200);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
    else if (value == null) out[key] = null;
  }
  return out;
}

export function toOperationAuditRow(event: OperationAuditEvent): OperationAuditRow {
  return {
    tenant_id: event.tenantId,
    user_id: event.actorId ?? null,
    action: event.action.slice(0, 80),
    resource_type: event.targetType.slice(0, 40),
    resource_id: event.targetId ?? null,
    details: { ...sanitizeAuditDetail(event.detail), result: event.result },
  };
}

/** 写入已有的 ActivityLog。测试里的精简数据库替身没有这张表时跳过，不让主流程失败。 */
export async function writeOperationAudit(db: unknown, event: OperationAuditEvent): Promise<void> {
  const writer = (db as { activityLog?: { create?: (args: { data: OperationAuditRow }) => Promise<unknown> } } | null)?.activityLog;
  if (!writer?.create) return;
  await writer.create({ data: toOperationAuditRow(event) });
}
