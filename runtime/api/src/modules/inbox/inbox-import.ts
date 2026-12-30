import { createHash } from 'crypto';
import {
  INBOX_CSV_HEADER,
  normalizeInboxKind,
  normalizeInboxPlatform,
  type InboxKind,
  type InboxPlatform,
} from './inbox.constants';
import { classifyInboxIntent } from './inbox-intent';
import type { InboxIntent } from './inbox.constants';

export interface InboxImportItem {
  platform: InboxPlatform;
  kind: InboxKind;
  authorName: string | null;
  body: string;
  occurredAt: Date;
  sourceUrl: string | null;
  externalId: string | null;
  intent: InboxIntent;
  dedupeKey: string;
}

export interface InboxImportFailure {
  line: number;
  reason: string;
}

export interface InboxImportParseResult {
  items: InboxImportItem[];
  failed: InboxImportFailure[];
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (ch === ',' && !quoted) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseOccurredAt(raw: unknown): Date | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const normalized = text.includes('T') ? text : text.replace(' ', 'T');
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function inboxDedupeKey(input: {
  platform: string;
  kind: string;
  externalId?: string | null;
  authorName?: string | null;
  body: string;
  occurredAt: Date;
}): string {
  const external = String(input.externalId ?? '').trim();
  if (external) return `ext:${external}`;
  const stamp = input.occurredAt.toISOString();
  return createHash('sha256')
    .update([input.platform, input.kind, input.authorName || '', input.body, stamp].join('|'))
    .digest('hex');
}

export function normalizeInboxItem(raw: Record<string, unknown>, line: number): { item?: InboxImportItem; failure?: InboxImportFailure } {
  const platform = normalizeInboxPlatform(raw.platform ?? raw['平台']);
  if (!platform) return { failure: { line, reason: '平台必须是公众号、小红书、抖音、B站、视频号、快手、知乎或百家号' } };
  const kind = normalizeInboxKind(raw.kind ?? raw.type ?? raw['类型']);
  if (!kind) return { failure: { line, reason: '类型必须是评论或私信' } };
  const body = String(raw.body ?? raw.content ?? raw['正文'] ?? '').trim();
  if (!body) return { failure: { line, reason: '正文不能为空' } };
  if (body.length > 4000) return { failure: { line, reason: '正文不能超过 4000 字' } };
  const occurredAt = parseOccurredAt(raw.occurredAt ?? raw.occurred_at ?? raw['发生时间']) ?? new Date();
  const authorName = String(raw.authorName ?? raw.author ?? raw['作者'] ?? '').trim() || null;
  const sourceUrl = String(raw.sourceUrl ?? raw.url ?? raw['作品链接'] ?? '').trim() || null;
  const externalId = String(raw.externalId ?? raw.external_id ?? raw['外部编号'] ?? '').trim() || null;
  const intent = classifyInboxIntent(body);
  return {
    item: {
      platform,
      kind,
      authorName,
      body,
      occurredAt,
      sourceUrl,
      externalId,
      intent,
      dedupeKey: inboxDedupeKey({ platform, kind, externalId, authorName, body, occurredAt }),
    },
  };
}

export function parseInboxCsv(csvRaw: unknown): InboxImportParseResult {
  const csv = String(csvRaw ?? '').replace(/^\uFEFF/, '').trim();
  if (!csv) return { items: [], failed: [{ line: 1, reason: '请粘贴或上传表格内容' }] };
  const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return { items: [], failed: [{ line: 1, reason: '表格至少需要表头和一行数据' }] };
  const header = splitCsvLine(lines[0]);
  const required = ['平台', '类型', '正文'];
  if (required.some((name) => !header.includes(name))) {
    return { items: [], failed: [{ line: 1, reason: '表格表头必须包含「平台」「类型」「正文」' }] };
  }
  const indexOf = (name: string) => header.indexOf(name);
  const items: InboxImportItem[] = [];
  const failed: InboxImportFailure[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    const raw = {
      平台: cells[indexOf('平台')] ?? '',
      类型: cells[indexOf('类型')] ?? '',
      作者: indexOf('作者') >= 0 ? cells[indexOf('作者')] : '',
      正文: cells[indexOf('正文')] ?? '',
      发生时间: indexOf('发生时间') >= 0 ? cells[indexOf('发生时间')] : '',
      作品链接: indexOf('作品链接') >= 0 ? cells[indexOf('作品链接')] : '',
      外部编号: indexOf('外部编号') >= 0 ? cells[indexOf('外部编号')] : '',
    };
    const parsed = normalizeInboxItem(raw, i + 1);
    if (parsed.failure) failed.push(parsed.failure);
    else if (parsed.item) items.push(parsed.item);
  }
  return { items, failed };
}

export function parseInboxJson(raw: unknown): InboxImportParseResult {
  const rows = Array.isArray(raw) ? raw : Array.isArray((raw as { items?: unknown })?.items) ? (raw as { items: unknown[] }).items : null;
  if (!rows) return { items: [], failed: [{ line: 1, reason: '请提供互动条目列表' }] };
  if (!rows.length) return { items: [], failed: [{ line: 1, reason: '没有可导入的互动条目' }] };
  const items: InboxImportItem[] = [];
  const failed: InboxImportFailure[] = [];
  rows.forEach((row, index) => {
    if (!row || typeof row !== 'object') {
      failed.push({ line: index + 1, reason: '这一条不是有效的互动记录' });
      return;
    }
    const parsed = normalizeInboxItem(row as Record<string, unknown>, index + 1);
    if (parsed.failure) failed.push(parsed.failure);
    else if (parsed.item) items.push(parsed.item);
  });
  return { items, failed };
}

export function inboxCsvTemplate(): string {
  return `${INBOX_CSV_HEADER}\n公众号,评论,示例作者,想了解课程怎么报名,2026-12-01 10:00,https://example.invalid/post,demo-1\n`;
}
