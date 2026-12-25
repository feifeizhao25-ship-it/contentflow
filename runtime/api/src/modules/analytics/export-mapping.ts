/** 把各平台创作后台导出表头映射成统一指标。只认真实列名，不补造缺失数字。 */
import { canonicalPlatform } from '../../common/platform-canonical';
import { platformLabelZh } from '../../common/platform-label';
import type { SheetTable } from './export-table';

export const EXPORT_PLATFORMS = [
  'douyin',
  'xhs',
  'wechat_mp',
  'bilibili',
  'weixin',
  'zhihu',
  'weibo',
  'toutiao',
  'kuaishou',
] as const;

export type ExportPlatform = (typeof EXPORT_PLATFORMS)[number] | 'generic';

export interface NormalizedExportRow {
  platform: ExportPlatform;
  externalId: string | null;
  title: string;
  titleNormalized: string;
  publishedAt: Date | null;
  publishedDay: string | null;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  completionRate: number | null;
  avgPlaySeconds: number | null;
}

export interface SkippedExportRow {
  line: number;
  reason: string;
}

const TITLE_ALIASES = ['作品标题', '文章标题', '笔记标题', '视频标题', '内容标题', '作品名称', '视频名称', '图文标题', '标题', '内容', '作品', '视频描述', '笔记'];
const VIEW_ALIASES = ['播放量', '阅读量', '曝光量', '观看数', '播放次数', '阅读次数', '观看量', '展现量', '浏览量', '阅读人数', '播放', '阅读', '观看', '曝光'];
const LIKE_ALIASES = ['点赞数', '赞同数', '点赞', '喜欢数', '获赞数', '获赞', '喜欢'];
const COMMENT_ALIASES = ['评论数', '评论量', '评论'];
const SHARE_ALIASES = ['分享数', '转发数', '分享量', '转发量', '分享', '转发'];
const SAVE_ALIASES = ['收藏数', '收藏量', '收藏'];
const COMPLETION_ALIASES = ['完播率', '播放完成率', '完整播放率'];
const AVG_PLAY_ALIASES = ['平均播放时长', '平均观看时长', '人均观看时长', '平均播放时长秒'];
const TIME_ALIASES = ['发布时间', '发表时间', '创建时间', '发布日期', '投稿时间', '日期', '时间'];
const ID_ALIASES = ['作品id', '作品编号', '视频id', '笔记id', '文章id', '内容id', '稿件id', 'aweme_id', 'item_id', 'id'];

const PLATFORM_HINTS: Array<{ platform: ExportPlatform; words: string[] }> = [
  { platform: 'douyin', words: ['抖音', 'douyin', '创作者服务平台'] },
  { platform: 'xhs', words: ['小红书', 'xiaohongshu', '笔记'] },
  { platform: 'wechat_mp', words: ['公众号', '微信公众', '图文阅读'] },
  { platform: 'bilibili', words: ['哔哩', 'bilibili', 'b站', '稿件'] },
  { platform: 'weixin', words: ['视频号', 'channels'] },
  { platform: 'zhihu', words: ['知乎', '赞同'] },
  { platform: 'weibo', words: ['微博', '转发'] },
  { platform: 'toutiao', words: ['头条', 'toutiao'] },
  { platform: 'kuaishou', words: ['快手', 'kuaishou'] },
];

export function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\s\u3000]/g, '')
    .replace(/[()（）[\]【】:：]/g, '')
    .toLowerCase();
}

export function normalizeTitle(raw: string): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function headerIndex(headers: string[], aliases: string[]): number {
  const normalized = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    const exact = normalized.findIndex((item) => item === key);
    if (exact >= 0) return exact;
  }
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    const partial = normalized.findIndex((item) => item.includes(key) && key.length >= 2);
    if (partial >= 0) return partial;
  }
  return -1;
}

export function findHeaderRow(rows: string[][]): number {
  let best = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, 12);
  for (let i = 0; i < limit; i += 1) {
    const headers = rows[i] ?? [];
    const score =
      (headerIndex(headers, TITLE_ALIASES) >= 0 ? 3 : 0) +
      (headerIndex(headers, VIEW_ALIASES) >= 0 ? 2 : 0) +
      (headerIndex(headers, LIKE_ALIASES) >= 0 ? 1 : 0) +
      (headerIndex(headers, TIME_ALIASES) >= 0 ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return bestScore >= 3 ? best : 0;
}

export function detectPlatform(input: { filename?: string; sheetName?: string; headers: string[]; hint?: string }): ExportPlatform {
  const hinted = canonicalPlatform(input.hint);
  if (EXPORT_PLATFORMS.includes(hinted as (typeof EXPORT_PLATFORMS)[number])) return hinted as ExportPlatform;
  const blob = `${input.filename ?? ''} ${input.sheetName ?? ''} ${input.headers.join(' ')}`.toLowerCase();
  const headerNorm = input.headers.map(normalizeHeader);
  if (headerNorm.some((item) => item.includes('笔记'))) return 'xhs';
  if (headerNorm.some((item) => item.includes('赞同'))) return 'zhihu';
  if (headerNorm.some((item) => item.includes('稿件'))) return 'bilibili';
  if (headerNorm.some((item) => item.includes('图文阅读') || item.includes('送达人数'))) return 'wechat_mp';
  for (const item of PLATFORM_HINTS) {
    if (item.words.some((word) => blob.includes(word.toLowerCase()))) return item.platform;
  }
  return 'generic';
}

export function platformDisplayName(platform: string): string {
  if (platform === 'generic') return '通用表格';
  return platformLabelZh(platform);
}

function parseMetric(raw: string | undefined): number | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text || text === '-' || text === '—' || text === '--') return null;
  const cleaned = text.replace(/,/g, '').replace(/%/g, '').replace(/次|人|个/g, '');
  if (/万$/.test(cleaned)) {
    const n = Number(cleaned.replace(/万$/, ''));
    return Number.isFinite(n) ? Math.round(n * 10000) : null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseCount(raw: string | undefined): number {
  const n = parseMetric(raw);
  if (n == null) return 0;
  if (n < 0) return 0;
  return Math.round(n);
}

function parseRate(raw: string | undefined): number | null {
  if (raw == null || String(raw).trim() === '') return null;
  const text = String(raw).trim();
  const n = parseMetric(text);
  if (n == null) return null;
  if (text.includes('%') || n > 1) return Math.max(0, Math.min(100, n));
  return Math.max(0, Math.min(100, n * 100));
}

function parseDurationSeconds(raw: string | undefined): number | null {
  if (raw == null || String(raw).trim() === '') return null;
  const text = String(raw).trim();
  const hms = text.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/);
  if (hms) return Number(hms[1] || 0) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  const n = parseMetric(text.replace(/秒|s$/i, ''));
  return n == null ? null : n;
}

export function parsePublishTime(raw: string | undefined): Date | null {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const serial = Number(text);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000));
  }
  const normalized = text.replace(/年|\/|\./g, '-').replace(/月/g, '-').replace(/日/g, ' ').replace(/\s+/g, ' ').trim();
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (!match) {
    const fallback = new Date(text);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  const iso = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}T${(match[4] || '00').padStart(2, '0')}:${(match[5] || '00').padStart(2, '0')}:${(match[6] || '00').padStart(2, '0')}+08:00`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function chinaDay(date: Date | null): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function dedupeKey(row: Pick<NormalizedExportRow, 'externalId' | 'titleNormalized' | 'publishedDay'>): string {
  if (row.externalId) return `id:${row.externalId}`;
  return `title:${row.titleNormalized}|${row.publishedDay || 'nodate'}`;
}

export function mapSheetRows(sheet: SheetTable, filename: string, hint?: string): {
  platform: ExportPlatform;
  platformName: string;
  rows: NormalizedExportRow[];
  skipped: SkippedExportRow[];
} {
  const headerAt = findHeaderRow(sheet.rows);
  const headers = sheet.rows[headerAt] ?? [];
  const platform = detectPlatform({ filename, sheetName: sheet.name, headers, hint });
  const titleIdx = headerIndex(headers, TITLE_ALIASES);
  const viewIdx = headerIndex(headers, VIEW_ALIASES);
  const likeIdx = headerIndex(headers, LIKE_ALIASES);
  const commentIdx = headerIndex(headers, COMMENT_ALIASES);
  const shareIdx = headerIndex(headers, SHARE_ALIASES);
  const saveIdx = headerIndex(headers, SAVE_ALIASES);
  const completionIdx = headerIndex(headers, COMPLETION_ALIASES);
  const avgIdx = headerIndex(headers, AVG_PLAY_ALIASES);
  const timeIdx = headerIndex(headers, TIME_ALIASES);
  const idIdx = headerIndex(headers, ID_ALIASES);
  const rows: NormalizedExportRow[] = [];
  const skipped: SkippedExportRow[] = [];
  if (titleIdx < 0) {
    skipped.push({ line: headerAt + 1, reason: '没有识别到标题列（作品标题 / 文章标题 / 笔记标题）' });
    return { platform, platformName: platformDisplayName(platform), rows, skipped };
  }
  for (let i = headerAt + 1; i < sheet.rows.length; i += 1) {
    const cells = sheet.rows[i] ?? [];
    const title = String(cells[titleIdx] ?? '').trim();
    if (!title) {
      skipped.push({ line: i + 1, reason: '标题为空' });
      continue;
    }
    if (/示例|样例|请删除/.test(title)) {
      skipped.push({ line: i + 1, reason: '示例行已跳过' });
      continue;
    }
    const publishedAt = parsePublishTime(timeIdx >= 0 ? cells[timeIdx] : undefined);
    const viewsRaw = viewIdx >= 0 ? cells[viewIdx] : '';
    const viewsParsed = parseMetric(viewsRaw);
    if (viewIdx >= 0 && viewsRaw && viewsParsed == null) {
      skipped.push({ line: i + 1, reason: '阅读或播放不是有效数字' });
      continue;
    }
    rows.push({
      platform,
      externalId: idIdx >= 0 && cells[idIdx] ? String(cells[idIdx]).trim() : null,
      title,
      titleNormalized: normalizeTitle(title),
      publishedAt,
      publishedDay: chinaDay(publishedAt),
      views: parseCount(viewIdx >= 0 ? cells[viewIdx] : '0'),
      likes: parseCount(likeIdx >= 0 ? cells[likeIdx] : '0'),
      comments: parseCount(commentIdx >= 0 ? cells[commentIdx] : '0'),
      shares: parseCount(shareIdx >= 0 ? cells[shareIdx] : '0'),
      saves: parseCount(saveIdx >= 0 ? cells[saveIdx] : '0'),
      completionRate: parseRate(completionIdx >= 0 ? cells[completionIdx] : undefined),
      avgPlaySeconds: parseDurationSeconds(avgIdx >= 0 ? cells[avgIdx] : undefined),
    });
  }
  return { platform, platformName: platformDisplayName(platform), rows, skipped };
}

export function pickBestSheet(sheets: SheetTable[]): SheetTable {
  const ranked = [...sheets].sort((a, b) => {
    const score = (sheet: SheetTable) => {
      const header = sheet.rows[findHeaderRow(sheet.rows)] ?? [];
      return (headerIndex(header, TITLE_ALIASES) >= 0 ? 5 : 0) + (headerIndex(header, VIEW_ALIASES) >= 0 ? 3 : 0) + sheet.rows.length;
    };
    return score(b) - score(a);
  });
  return ranked[0] ?? { name: 'Sheet1', rows: [] };
}
