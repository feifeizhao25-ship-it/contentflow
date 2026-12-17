import { balanceQuotes } from '../ai/quote-balance';

/**
 * 人工发布素材的标题。
 * 优先用内容包里该平台自己的适配标题（platform_variants / platform_payloads），
 * 没有时才用内容包主标题，两边都没有才用平台快照标题。
 */
export function manualKitTitle(input: {
  platform: string;
  aiParams?: unknown;
  primaryTitle?: string | null;
  snapshotTitle?: string | null;
}): string {
  const specific = platformVariantTitle(input.aiParams, input.platform);
  if (specific) return balanceQuotes(specific);
  const primary = String(input.primaryTitle ?? '').trim();
  if (primary) return balanceQuotes(primary);
  return balanceQuotes(String(input.snapshotTitle ?? '').trim());
}

export function platformVariantTitle(aiParams: unknown, platform: string): string {
  const key = String(platform ?? '').trim();
  if (!key) return '';
  for (const record of candidateRecords(aiParams)) {
    const fromList = titleFromList(record.platform_variants, key);
    if (fromList) return fromList;
    const fromMap = titleFromMap(record.platform_payloads, key);
    if (fromMap) return fromMap;
  }
  return '';
}

function candidateRecords(value: unknown): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 4) return;
    const record = node as Record<string, unknown>;
    out.push(record);
    if (record.data) visit(record.data, depth + 1);
    if (record.pack) visit(record.pack, depth + 1);
  };
  if (typeof value === 'string') {
    try {
      visit(JSON.parse(value), 0);
    } catch {
      return out;
    }
    return out;
  }
  visit(value, 0);
  return out;
}

function titleFromList(value: unknown, platform: string): string {
  if (!Array.isArray(value)) return '';
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (String(row.platform ?? '') !== platform) continue;
    const title = firstTitle(row);
    if (title) return title;
  }
  return '';
}

function titleFromMap(value: unknown, platform: string): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const row = (value as Record<string, unknown>)[platform];
  if (!row || typeof row !== 'object') return '';
  return firstTitle(row as Record<string, unknown>);
}

function firstTitle(row: Record<string, unknown>): string {
  for (const key of ['title', 'adapted_title', 'adaptedTitle']) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}
