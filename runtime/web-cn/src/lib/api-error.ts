/**
 * 把后端 / 网络的失败变成能给用户看的中文。
 *
 * 后端的错误信封是 `{ success: false, error: { code, message, ... } }`，而前端各处读的是顶层
 * `message`：读不到，于是「邮箱已被注册」「发布次数已达上限」「内容未通过合规检查」这些
 * 后端明明写好的中文原因全被替换成「服务响应异常」。反过来，直接把 `error.message`
 * 渲染上屏，又会把 `Failed to fetch`、`Unexpected token <` 这类英文原文露给用户。
 * 统一从这里取：先认含中文的文字；没有中文时按错误码对照表取中文；仍没有就由调用方用兜底。
 */

import { ERROR_CATALOG, fallbackMessage } from './error-catalog';

const CJK = /[㐀-鿿]/;

const CODE_ALIAS: Record<string, keyof typeof ERROR_CATALOG> = {
  AI_MONTHLY_QUOTA: 'QUOTA_EXHAUSTED',
  PUBLISH_MONTHLY_QUOTA: 'QUOTA_EXHAUSTED',
  QUOTA_EXCEEDED: 'QUOTA_EXHAUSTED',
};

/**
 * 每日用量上限：后端产品级 503 + error.code = AI_PRODUCT_DAILY_LIMIT，或租户级 429 + error.code = AI_DAILY_LIMIT。
 * 界面一律显示这句固定中文：说明今天额度用完、请明天再试。不给「重试」入口，也不把后端原文
 * （将来可能带数字）原样展示；任何地方都不出现金额。
 */
export const AI_PRODUCT_DAILY_LIMIT_CODE = 'AI_PRODUCT_DAILY_LIMIT';
export const AI_TENANT_DAILY_LIMIT_CODE = 'AI_DAILY_LIMIT';
export const AI_PRODUCT_DAILY_LIMIT_MESSAGE = '今天的 AI 额度已用完，请明天再试。';

const DAILY_LIMIT_CODES = new Set([AI_PRODUCT_DAILY_LIMIT_CODE, AI_TENANT_DAILY_LIMIT_CODE]);

function errorCode(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const rec = body as { error?: unknown; code?: unknown };
  const err = rec.error;
  if (err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string') return (err as { code: string }).code;
  if (typeof err === 'string') return err;
  if (typeof rec.code === 'string') return rec.code;
  return undefined;
}

/** 捕获到的异常是否是「今日用量上限」：认 FriendlyApiError.code，也认经服务端路由转发后只剩的固定文案。 */
export function isDailyLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (typeof code === 'string' && DAILY_LIMIT_CODES.has(code)) || message === AI_PRODUCT_DAILY_LIMIT_MESSAGE;
}

export const hasChinese = (value: unknown): value is string => typeof value === 'string' && CJK.test(value);

function candidates(body: any): unknown[] {
  if (!body || typeof body !== 'object') return [];
  const raw = [body.message, body.error?.message, body.data?.message, typeof body.error === 'string' ? body.error : undefined];
  return raw.flatMap((item) => (Array.isArray(item) ? item : [item]));
}

/** 从响应体里取第一条中文原因；没有中文时按错误码对照表取中文。仍没有则返回 null。 */
export function apiErrorText(body: unknown): string | null {
  if (DAILY_LIMIT_CODES.has(errorCode(body) || '')) return AI_PRODUCT_DAILY_LIMIT_MESSAGE;
  for (const item of candidates(body)) {
    if (hasChinese(item)) return item;
  }
  const code = errorCode(body);
  if (typeof code !== 'string') return null;
  const key = CODE_ALIAS[code] || code;
  return key in ERROR_CATALOG ? fallbackMessage(key, false) : null;
}

/** 从捕获到的异常里取中文原因；英文原文（网络层、解析层）一律换成兜底文案。 */
export function safeErrorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : (error as any)?.message;
  return hasChinese(message) ? message : fallback;
}
