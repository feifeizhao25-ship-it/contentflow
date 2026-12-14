import { createHmac, timingSafeEqual } from 'node:crypto';

export const HANDOFF_TTL_MS = 15 * 60 * 1000;

export function handoffSecret(env: Record<string, string | undefined> = process.env): string {
  return String(env.HANDOFF_TOKEN_SECRET || env.JWT_SECRET || '').trim();
}

export function signHandoff(payload: { taskId: string; tenantId: string }, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ taskId: payload.taskId, tenantId: payload.tenantId, exp: now + HANDOFF_TTL_MS })).toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function readHandoff(token: string, secret: string, now = Date.now()): { taskId: string; tenantId: string } | { error: 'expired' | 'invalid' } {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !secret) return { error: 'invalid' };
  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { error: 'invalid' };
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { taskId?: string; tenantId?: string; exp?: number };
    if (!parsed.taskId || !parsed.tenantId || typeof parsed.exp !== 'number') return { error: 'invalid' };
    if (parsed.exp < now) return { error: 'expired' };
    return { taskId: parsed.taskId, tenantId: parsed.tenantId };
  } catch {
    return { error: 'invalid' };
  }
}
