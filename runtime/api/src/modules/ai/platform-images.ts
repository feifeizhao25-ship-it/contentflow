/**
 * 各平台适配配图。
 * 有国内/国际 MiniMax 密钥且 AI_LOCAL_STUB 不是 1 时，走 image-01。
 * 没有密钥或显式桩模式时，返回按平台比例画好的本地封面，界面和测试都能看到图。
 * 超日成本或内容审核不通过时，不调用 MiniMax。
 */
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { chinaDayStart } from '../../common/china-period';
import { DOMESTIC_IMAGE_MODEL_PRICES } from './model-pricing';
import { buildMinimaxImageBody, parseMinimaxImage, MinimaxError } from './minimax-provider';

export const AI_IMAGE_LABEL = '本配图由 AI 生成';
/** 封面上必须看得见的合规标注。本地排版回退同样属于生成图，也要带上。 */
export const COVER_AI_MARK = 'AI 生成';
/** 兼容旧字段名：本地封面不再标成「模板封面」。 */
export const TEMPLATE_COVER_LABEL = COVER_AI_MARK;
export const LOCAL_COVER_NOTICE = '当前未调用 AI 绘图模型，已使用本地主题排版封面（渐变底色、主题图形与标题排版），不是 AI 绘制的图片。图上已标注「AI 生成」与「本地排版封面」。';
export const LIVE_COVER_NOTICE = '已按平台规范尺寸生成封面，图上已标注「AI 生成」。';
export const MINIMAX_IMAGE_BASE = 'https://api.minimaxi.com';
export const DEFAULT_IMAGE_DAILY_CAP_CNY = 5;

export interface PlatformImageSpec {
  id: string;
  aliases: string[];
  name: string;
  aspectRatio: string;
  width: number;
  height: number;
  /** 传给 MiniMax 的像素尺寸，能映射到官方 aspect_ratio。 */
  size: string;
  style: string;
  fill: string;
  paper: string;
}

export const PLATFORM_IMAGE_SPECS: PlatformImageSpec[] = [
  { id: 'xiaohongshu', aliases: ['xiaohongshu', 'xhs'], name: '小红书', aspectRatio: '3:4', width: 768, height: 1024, size: '768x1024', style: '竖版封面卡片，生活感，留白干净', fill: '#8C3A3A', paper: '#F8F1EA' },
  { id: 'douyin', aliases: ['douyin'], name: '抖音', aspectRatio: '9:16', width: 720, height: 1280, size: '720x1280', style: '竖版封面，主体居中，对比清楚', fill: '#1C1C1C', paper: '#F4F4F4' },
  { id: 'shipinhao', aliases: ['shipinhao', 'wechat_channels', 'weixin'], name: '视频号', aspectRatio: '9:16', width: 720, height: 1280, size: '720x1280', style: '竖版封面，口语场景，主体清晰', fill: '#0E6B4F', paper: '#F3F7F4' },
  { id: 'wechat_oa', aliases: ['wechat_oa', 'gongzhonghao', 'wechat_mp'], name: '公众号', aspectRatio: '2.35:1', width: 940, height: 400, size: '940x400', style: '横版头图，信息层次清楚', fill: '#1F4B3A', paper: '#F7F4EE' },
  { id: 'bilibili', aliases: ['bilibili'], name: 'B站', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版封面，主体突出', fill: '#1B3A6B', paper: '#F4F7FB' },
  { id: 'weibo', aliases: ['weibo'], name: '微博', aspectRatio: '1:1', width: 1024, height: 1024, size: '1024x1024', style: '方形卡片，一句话画面', fill: '#C45C26', paper: '#FFF6EE' },
  { id: 'zhihu', aliases: ['zhihu'], name: '知乎', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版题图，克制清楚', fill: '#174E7A', paper: '#F5F8FB' },
  { id: 'toutiao', aliases: ['toutiao', 'jinritoutiao'], name: '头条号', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版资讯封面，标题区留白', fill: '#C0392B', paper: '#FDF6F4' },
  { id: 'baijiahao', aliases: ['baijiahao', 'baijia'], name: '百家号', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版封面，主题清楚', fill: '#2C5F8A', paper: '#F4F8FB' },
  { id: 'kuaishou', aliases: ['kuaishou'], name: '快手', aspectRatio: '9:16', width: 720, height: 1280, size: '720x1280', style: '竖版封面，口播场景，主体清楚', fill: '#FF6600', paper: '#FFF6EE' },
];

export interface PlatformImage {
  platform: string;
  platformName: string;
  aspectRatio: string;
  prompt: string;
  url: string;
  aiGeneratedLabel: string;
  source: 'minimax' | 'local';
  fallbackNotice?: string;
  blocked?: boolean;
  blockReason?: string;
}

export interface ImageProviderConfig {
  mode: 'live' | 'stub';
  apiKey: string;
  base: string;
  model: string;
  dailyCapCny: number;
  priceCny: number;
}

export function resolveImageProvider(env: Record<string, string | undefined>): ImageProviderConfig {
  const stub = String(env.AI_LOCAL_STUB ?? '').trim() === '1';
  const global = String(env.MARKET_REGION ?? '').trim() === 'global';
  const dedicated = String(global ? env.MINIMAX_INTL_API_KEY : env.MINIMAX_CN_API_KEY ?? '').trim();
  const fallback = String(env.MINIMAX_API_KEY ?? '').trim();
  const apiKey = dedicated || fallback;
  const model = String(env.MINIMAX_IMAGE_MODEL ?? '').trim() || 'image-01';
  const price = DOMESTIC_IMAGE_MODEL_PRICES[model]?.cnyPerImage ?? DOMESTIC_IMAGE_MODEL_PRICES['image-01'].cnyPerImage;
  const capRaw = Number(env.MINIMAX_IMAGE_DAILY_CAP_CNY);
  const dailyCapCny = Number.isFinite(capRaw) && capRaw > 0 ? capRaw : DEFAULT_IMAGE_DAILY_CAP_CNY;
  const base = String(env.MINIMAX_IMAGE_API_BASE ?? MINIMAX_IMAGE_BASE).trim().replace(/\/+$/, '') || MINIMAX_IMAGE_BASE;
  return {
    mode: stub || !apiKey ? 'stub' : 'live',
    apiKey,
    base,
    model,
    dailyCapCny,
    priceCny: price,
  };
}

export function specForPlatform(platform: string): PlatformImageSpec | null {
  const key = String(platform || '').trim().toLowerCase();
  return PLATFORM_IMAGE_SPECS.find((spec) => spec.id === key || spec.aliases.includes(key)) ?? null;
}

export function wouldExceedImageCap(spentCny: number, nextCny: number, capCny: number): boolean {
  const spent = Number.isFinite(spentCny) && spentCny > 0 ? spentCny : 0;
  return spent + nextCny > capCny + 1e-9;
}

const ABSOLUTE_MEDICAL = ['包治百病', '根治糖尿病', '100%治愈', '百分之百治愈', '百分百治愈', '药到病除'];

/** 输入里的绝对化医疗承诺。辟谣、加引号的提及不拦，和正文合规同一口径。 */
export function absoluteMedicalPrecheck(text: string): { blocked: boolean; phrases: string[]; message: string; complianceWarning: string | null } {
  const raw = String(text || '').normalize('NFKC');
  const phrases = ABSOLUTE_MEDICAL.filter((phrase) => raw.includes(phrase));
  if (!phrases.length) return { blocked: false, phrases: [], message: '', complianceWarning: null };
  const judged = evaluateDomesticContent(raw);
  const blocking = judged.level === 'violation' || judged.hits.some((hit) => hit.severity === 'block' && hit.matchedTerms.some((term) => phrases.some((phrase) => term.includes(phrase) || phrase.includes(term))));
  if (!blocking) return { blocked: false, phrases: [], message: '', complianceWarning: null };
  const message = `输入包含绝对化医疗承诺（${phrases.join('、')}），已拦截，不会按这个说法生成。合规规则库仍待人工复核，这次拦截只针对输入里的原句，不是已通过审核的结论。`;
  return { blocked: true, phrases, message, complianceWarning: message };
}

export function imagePromptBlocked(text: string): { blocked: boolean; message: string } {
  const medical = absoluteMedicalPrecheck(text);
  if (medical.blocked) return { blocked: true, message: medical.message };
  const judged = evaluateDomesticContent(text);
  if (judged.level === 'violation') {
    return { blocked: true, message: '配图描述没有通过内容审核，未调用图片模型。' };
  }
  return { blocked: false, message: '' };
}

function xml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 封面上只留中文、数字和常用标点，避免把英文提示词画进去。 */
export function coverCaption(topic: string): string {
  const kept = String(topic || '').replace(/[A-Za-z]/g, '').replace(/\s+/g, '').trim();
  const chars = [...kept].filter((ch) => /[\u3400-\u9fff0-9，。、：；！？]/.test(ch)).slice(0, 36);
  return chars.join('') || '内容封面';
}

/** 字形盒：基线之上约占字号的 92%，之下留一点标点下沿。用来判断文字会不会叠在一起。 */
const COVER_ASCENT = 0.92;
const COVER_DESCENT = 0.18;

export interface CoverTextRun {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fill: string;
}

export interface CoverLayout {
  width: number;
  height: number;
  pad: number;
  runs: CoverTextRun[];
}

export interface CoverGlyphBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** 中文和全角标点按一个字号宽，数字和半角符号按 0.62 个字号，略宽于常见无衬线字体。 */
export function coverTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') width += fontSize * 0.34;
    else if (/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)) width += fontSize;
    else width += fontSize * 0.62;
  }
  return Math.ceil(width);
}

export function coverGlyphBox(run: Pick<CoverTextRun, 'text' | 'x' | 'y' | 'fontSize'>): CoverGlyphBox {
  return {
    top: run.y - run.fontSize * COVER_ASCENT,
    bottom: run.y + run.fontSize * COVER_DESCENT,
    left: run.x,
    right: run.x + coverTextWidth(run.text, run.fontSize),
  };
}

function shrinkToWidth(text: string, preferred: number, maxWidth: number, min: number): number {
  let size = preferred;
  while (size > min && coverTextWidth(text, size) > maxWidth) size -= 1;
  return size;
}

function fitLine(text: string, fontSize: number, maxWidth: number): string {
  if (coverTextWidth(text, fontSize) <= maxWidth) return text;
  const chars = [...text];
  let kept = '';
  for (const ch of chars) {
    const candidate = `${kept}${ch}…`;
    if (coverTextWidth(candidate, fontSize) > maxWidth) break;
    kept += ch;
  }
  return kept ? `${kept}…` : '…';
}

/** 短标题一行；超过 8 个字从中间拆成两行。一行放不下时再按宽度折行，最多三行。 */
function splitCaptionLines(text: string, fontSize: number, maxWidth: number): string[] {
  const chars = [...text];
  const balanced = chars.length <= 8
    ? [text]
    : [chars.slice(0, Math.ceil(chars.length / 2)).join(''), chars.slice(Math.ceil(chars.length / 2)).join('')].filter((line) => line.length > 0);
  if (balanced.every((line) => coverTextWidth(line, fontSize) <= maxWidth)) return balanced;

  const lines: string[] = [];
  let index = 0;
  while (index < chars.length && lines.length < 3) {
    if (lines.length === 2) {
      lines.push(fitLine(chars.slice(index).join(''), fontSize, maxWidth));
      break;
    }
    let current = '';
    while (index < chars.length) {
      const next = current + chars[index];
      if (current && coverTextWidth(next, fontSize) > maxWidth) break;
      current = next;
      index += 1;
    }
    if (!current) break;
    lines.push(current);
  }
  return lines.length ? lines : [fitLine(text, fontSize, maxWidth)];
}

/**
 * 字号按短边计算。16:9 横图如果按宽度取字号，主标题会压到「16:9 封面」上。
 * 平台名和比例副标题贴在上方，说明贴在下方，正文放在两者之间的空档里。
 */
export function layoutPlatformCover(spec: PlatformImageSpec, topic: string): CoverLayout {
  const short = Math.min(spec.width, spec.height);
  const pad = Math.max(24, Math.round(short * 0.05));
  const inset = Math.max(16, Math.round(short * 0.045));
  const x = pad + inset;
  const maxWidth = Math.max(80, spec.width - x - pad - inset);
  const gap = Math.max(14, Math.round(short * 0.022));
  const caption = coverCaption(topic);
  const subtitle = `${spec.aspectRatio} 封面`;
  const innerTop = pad + 8;
  const innerBottom = spec.height - pad - 8;

  let titleSize = Math.min(56, Math.max(26, Math.round(short * 0.064)));
  let labelSize = Math.min(26, Math.max(15, Math.round(short * 0.03)));
  let bodySize = Math.min(36, Math.max(18, Math.round(short * 0.042)));
  titleSize = shrinkToWidth(spec.name, titleSize, maxWidth, 20);
  labelSize = shrinkToWidth(subtitle, labelSize, maxWidth, 13);
  const markPreferred = Math.max(labelSize, Math.ceil(short * 0.05));
  labelSize = Math.min(labelSize, shrinkToWidth(COVER_AI_MARK, markPreferred, maxWidth, 13));
  const markSize = Math.max(labelSize, Math.min(markPreferred, Math.max(13, Math.floor(maxWidth / 4))));

  const place = (title: number, label: number, body: number): CoverLayout => {
    const lines = splitCaptionLines(caption, body, maxWidth);
    const nameY = Math.round(innerTop + title * COVER_ASCENT);
    const subtitleY = Math.round(nameY + title * COVER_DESCENT + gap + label * COVER_ASCENT);
    const labelY = Math.round(innerBottom - markSize * COVER_DESCENT);
    const zoneTop = subtitleY + label * COVER_DESCENT + gap;
    const zoneBottom = labelY - markSize * COVER_ASCENT - gap;
    const blockHeight = lines.length * body * (COVER_ASCENT + COVER_DESCENT) + Math.max(0, lines.length - 1) * gap;
    const startTop = zoneTop + Math.max(0, (zoneBottom - zoneTop - blockHeight) / 2);
    const runs: CoverTextRun[] = [
      { text: spec.name, x, y: nameY, fontSize: title, fill: spec.fill },
      { text: subtitle, x, y: subtitleY, fontSize: label, fill: spec.fill },
    ];
    let top = startTop;
    for (const line of lines) {
      const y = Math.round(top + body * COVER_ASCENT);
      runs.push({ text: line, x, y, fontSize: body, fill: '#243028' });
      top = y + body * COVER_DESCENT + gap;
    }
    runs.push({ text: COVER_AI_MARK, x, y: labelY, fontSize: markSize, fill: spec.fill });
    return { width: spec.width, height: spec.height, pad, runs };
  };

  const fits = (layout: CoverLayout): boolean => {
    const innerLeft = pad + 4;
    const innerRight = spec.width - pad - 4;
    const innerCardTop = pad + 4;
    const innerCardBottom = spec.height - pad - 4;
    for (let i = 0; i < layout.runs.length; i += 1) {
      const box = coverGlyphBox(layout.runs[i]);
      if (box.top < innerCardTop || box.bottom > innerCardBottom || box.left < innerLeft || box.right > innerRight) return false;
      for (let j = i + 1; j < layout.runs.length; j += 1) {
        const other = coverGlyphBox(layout.runs[j]);
        const verticalClear = box.bottom + 8 <= other.top || other.bottom + 8 <= box.top;
        const horizontalClear = box.right + 8 <= other.left || other.right + 8 <= box.left;
        if (!verticalClear && !horizontalClear) return false;
      }
    }
    return true;
  };

  for (let attempt = 0; attempt < 28; attempt += 1) {
    const layout = place(titleSize, labelSize, bodySize);
    if (fits(layout)) return layout;
    if (bodySize > 16) bodySize -= 1;
    else if (titleSize > 22) titleSize -= 1;
    else if (labelSize > 12) labelSize -= 1;
    else return layout;
  }
  return place(titleSize, labelSize, bodySize);
}

/**
 * 本地主题排版封面的装饰层：渐变底、柔光圆、主题色块与标题装饰线。
 * 只画图形不写文字，避免和标题、正文、标识的排版互相压住。
 */
function localCoverDecor(spec: PlatformImageSpec, layout: CoverLayout): string {
  const w = layout.width;
  const h = layout.height;
  const short = Math.min(w, h);
  const pad = layout.pad;
  const id = spec.id.replace(/[^a-z0-9]/gi, '');
  const accentY = Math.round(h * 0.30);
  const accentW = Math.round(short * 0.16);
  const x = pad + Math.max(16, Math.round(short * 0.045));
  return [
    '<defs>',
    `<linearGradient id="bg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${spec.fill}"/><stop offset="1" stop-color="${spec.fill}" stop-opacity="0.72"/></linearGradient>`,
    `<linearGradient id="paper-${id}" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.55" stop-color="${spec.paper}"/><stop offset="1" stop-color="${spec.paper}"/></linearGradient>`,
    `<radialGradient id="glow-${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${spec.fill}" stop-opacity="0.16"/><stop offset="1" stop-color="${spec.fill}" stop-opacity="0"/></radialGradient>`,
    '</defs>',
    `<rect width="100%" height="100%" fill="url(#bg-${id})"/>`,
    `<circle cx="${Math.round(w * 0.92)}" cy="${Math.round(h * 0.06)}" r="${Math.round(short * 0.20)}" fill="#FFFFFF" opacity="0.10"/>`,
    `<circle cx="${Math.round(w * 0.04)}" cy="${Math.round(h * 0.96)}" r="${Math.round(short * 0.16)}" fill="#FFFFFF" opacity="0.08"/>`,
    `<rect x="${pad}" y="${pad}" width="${w - pad * 2}" height="${h - pad * 2}" rx="28" fill="url(#paper-${id})"/>`,
    `<circle cx="${Math.round(w * 0.80)}" cy="${Math.round(h * 0.22)}" r="${Math.round(short * 0.30)}" fill="url(#glow-${id})"/>`,
    `<circle cx="${Math.round(w * 0.22)}" cy="${Math.round(h * 0.78)}" r="${Math.round(short * 0.26)}" fill="url(#glow-${id})"/>`,
    `<circle cx="${Math.round(w - pad - short * 0.12)}" cy="${Math.round(pad + short * 0.12)}" r="${Math.round(short * 0.075)}" fill="none" stroke="${spec.fill}" stroke-opacity="0.22" stroke-width="${Math.max(3, Math.round(short * 0.008))}"/>`,
    `<circle cx="${Math.round(w - pad - short * 0.20)}" cy="${Math.round(pad + short * 0.07)}" r="${Math.round(short * 0.018)}" fill="${spec.fill}" opacity="0.35"/>`,
    `<rect x="${x}" y="${accentY}" width="${accentW}" height="${Math.max(5, Math.round(short * 0.01))}" rx="3" fill="${spec.fill}" opacity="0.85"/>`,
  ].join('\n  ');
}

export function localPlatformCard(spec: PlatformImageSpec, topic: string): string {
  const layout = layoutPlatformCover(spec, topic);
  const mark = layout.runs.find((run) => run.text === COVER_AI_MARK);
  const localLabel = '本地排版封面';
  const localLabelSize = mark ? Math.max(14, Math.round(mark.fontSize * 0.62)) : 16;
  const localLabelSvg = mark
    ? `<text x="${layout.width - layout.pad - Math.max(16, Math.round(Math.min(layout.width, layout.height) * 0.045))}" y="${mark.y}" text-anchor="end" fill="${spec.fill}" fill-opacity="0.85" font-size="${localLabelSize}" font-family="sans-serif">${localLabel}</text>`
    : '';
  const badge = mark
    ? `<rect x="${Math.max(layout.pad, mark.x - 8)}" y="${Math.round(mark.y - mark.fontSize * COVER_ASCENT - 6)}" width="${coverTextWidth(mark.text, mark.fontSize) + 16}" height="${Math.round(mark.fontSize * (COVER_ASCENT + COVER_DESCENT) + 12)}" rx="8" fill="#111111"/>`
    : '';
  const texts = layout.runs
    .map((run) => {
      const fill = run.text === COVER_AI_MARK ? '#FFFFFF' : run.fill;
      return `<text x="${run.x}" y="${run.y}" fill="${fill}" font-size="${run.fontSize}" font-family="sans-serif">${xml(run.text)}</text>`;
    })
    .join('\n  ');
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">
  ${localCoverDecor(spec, layout)}
  ${badge}
  ${localLabelSvg}
  ${texts}
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** 把模型返回的位图嵌进带「AI 生成」标注的画面，保证下载和预览都能看见标识。 */
export function stampAiMarkOnRaster(dataUrl: string, spec: PlatformImageSpec): string {
  const fontSize = Math.max(18, Math.ceil(Math.min(spec.width, spec.height) * 0.05));
  const pad = Math.max(16, Math.round(fontSize * 0.6));
  const boxW = coverTextWidth(COVER_AI_MARK, fontSize) + pad * 2;
  const boxH = Math.round(fontSize * 1.4);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}" viewBox="0 0 ${spec.width} ${spec.height}">
  <image href="${xml(dataUrl)}" width="${spec.width}" height="${spec.height}" preserveAspectRatio="xMidYMid slice"/>
  <rect x="${pad}" y="${pad}" width="${boxW}" height="${boxH}" rx="8" fill="#111111"/>
  <text x="${pad * 2}" y="${pad + Math.round(fontSize * 1.05)}" fill="#FFFFFF" font-size="${fontSize}" font-family="sans-serif">${COVER_AI_MARK}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildImagePrompt(spec: PlatformImageSpec, topic: string): string {
  const caption = coverCaption(topic);
  return `${spec.name}纯视觉封面摄影，比例${spec.aspectRatio}，${spec.style}。画面表现：${caption}。严禁生成任何汉字、英文字母、数字、水印、角标、logo、店铺牌匾、包装印刷字或标语，画面保持纯净无文字。`;
}

function localImage(spec: PlatformImageSpec, platform: string, topic: string, extra?: { blocked?: boolean; blockReason?: string }): PlatformImage {
  return {
    platform,
    platformName: spec.name,
    aspectRatio: spec.aspectRatio,
    prompt: buildImagePrompt(spec, topic),
    url: extra?.blocked ? '' : localPlatformCard(spec, topic),
    aiGeneratedLabel: AI_IMAGE_LABEL,
    source: 'local',
    fallbackNotice: extra?.blocked ? extra.blockReason : LOCAL_COVER_NOTICE,
    blocked: extra?.blocked,
    blockReason: extra?.blockReason,
  };
}

export async function spentImageCnyToday(prisma: { costLedger?: { findMany?: (args: unknown) => Promise<Array<{ cost_est_cny?: number }>> } } | undefined, tenantId: string, now = new Date()): Promise<number> {
  const findMany = prisma?.costLedger?.findMany;
  if (!tenantId || typeof findMany !== 'function') return 0;
  const rows = await findMany({
    where: { tenant_id: tenantId, source: 'image', created_at: { gte: chinaDayStart(now) } },
    select: { cost_est_cny: true },
  });
  return rows.reduce((sum, row) => sum + (Number(row.cost_est_cny) || 0), 0);
}

async function recordImageCost(prisma: { costLedger?: { create?: (args: unknown) => Promise<unknown> } } | undefined, tenantId: string, model: string, costCny: number) {
  const create = prisma?.costLedger?.create;
  if (!tenantId || typeof create !== 'function' || !(costCny > 0)) return;
  await create({
    data: {
      tenant_id: tenantId,
      source: 'image',
      tokens_used: 0,
      cost_est_usd: 0,
      cost_est_cny: costCny,
      model_name: model,
    },
  });
}

async function minimaxOne(cfg: ImageProviderConfig, prompt: string, size: string, fetchImpl: typeof fetch): Promise<{ mimeType: string; buffer: Buffer }> {
  const res = await fetchImpl(`${cfg.base}/v1/image_generation`, {
    method: 'POST',
    signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(buildMinimaxImageBody(cfg.model, prompt, size)),
  });
  if (!res.ok) throw new MinimaxError(`MiniMax 请求失败 HTTP ${res.status}`, res.status, res.status === 402);
  return parseMinimaxImage(await res.json());
}

export async function generatePlatformImageSet(input: {
  topic: string;
  script?: string;
  platforms: string[];
  env?: Record<string, string | undefined>;
  tenantId?: string;
  prisma?: { costLedger?: { findMany?: (args: unknown) => Promise<Array<{ cost_est_cny?: number }>>; create?: (args: unknown) => Promise<unknown> } };
  fetchImpl?: typeof fetch;
  forceStub?: boolean;
  now?: Date;
}): Promise<{ images: PlatformImage[]; coverImageUrl: string | null; blocked: boolean; complianceWarning: string | null; fallbackNotice: string | null }> {
  const env = input.env ?? process.env;
  const cfg = resolveImageProvider(env);
  const live = cfg.mode === 'live' && !input.forceStub;
  const text = [input.topic, input.script].filter(Boolean).join('\n');
  const moderation = imagePromptBlocked(text);
  const seen = new Set<string>();
  const specs = input.platforms.map((platform) => ({ platform, spec: specForPlatform(platform) })).filter((item): item is { platform: string; spec: PlatformImageSpec } => {
    if (!item.spec || seen.has(item.spec.id)) return false;
    seen.add(item.spec.id);
    return true;
  });
  if (!specs.length) return { images: [], coverImageUrl: null, blocked: false, complianceWarning: null, fallbackNotice: null };

  if (moderation.blocked) {
    const images = specs.map(({ platform, spec }) => localImage(spec, platform, input.topic, { blocked: true, blockReason: moderation.message }));
    return { images, coverImageUrl: null, blocked: true, complianceWarning: moderation.message, fallbackNotice: moderation.message };
  }

  let spent = live ? await spentImageCnyToday(input.prisma, input.tenantId || '', input.now) : 0;
  const images: PlatformImage[] = [];
  let capMessage: string | null = null;
  for (const { platform, spec } of specs) {
    if (live && wouldExceedImageCap(spent, cfg.priceCny, cfg.dailyCapCny)) {
      capMessage = `今日配图费用已达上限（${cfg.dailyCapCny} 元），未继续调用图片模型。`;
      images.push(localImage(spec, platform, input.topic, { blocked: true, blockReason: capMessage }));
      continue;
    }
    if (!live) {
      images.push(localImage(spec, platform, input.topic));
      continue;
    }
    try {
      const image = await minimaxOne(cfg, buildImagePrompt(spec, input.topic), spec.size, input.fetchImpl ?? fetch);
      const raw = `data:${image.mimeType};base64,${image.buffer.toString('base64')}`;
      const url = stampAiMarkOnRaster(raw, spec);
      await recordImageCost(input.prisma, input.tenantId || '', cfg.model, cfg.priceCny);
      spent += cfg.priceCny;
      images.push({
        platform,
        platformName: spec.name,
        aspectRatio: spec.aspectRatio,
        prompt: buildImagePrompt(spec, input.topic),
        url,
        aiGeneratedLabel: AI_IMAGE_LABEL,
        source: 'minimax',
        fallbackNotice: LIVE_COVER_NOTICE,
      });
    } catch {
      images.push(localImage(spec, platform, input.topic));
    }
  }
  const cover = images.find((image) => image.url)?.url ?? null;
  const blocked = images.length > 0 && images.every((image) => image.blocked);
  const fallbackNotice = images.some((image) => image.source === 'local' && image.url)
    ? LOCAL_COVER_NOTICE
    : images.some((image) => image.source === 'minimax')
      ? LIVE_COVER_NOTICE
      : capMessage;
  return { images, coverImageUrl: cover, blocked, complianceWarning: capMessage, fallbackNotice };
}

export function materialsFromContents(rows: Array<{ id?: string; title?: string | null; created_at?: Date | string | null; ai_params?: unknown; cover_url?: string | null }>): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const params = row.ai_params && typeof row.ai_params === 'object' ? row.ai_params as { images?: unknown } : {};
    const images = Array.isArray(params.images) ? params.images : [];
    let added = 0;
    for (const image of images) {
      if (!image || typeof image !== 'object') continue;
      const item = image as { url?: unknown; platform?: unknown; platformName?: unknown; aspectRatio?: unknown; aiGeneratedLabel?: unknown; blocked?: unknown };
      const url = typeof item.url === 'string' ? item.url : '';
      if (!url || item.blocked === true) continue;
      added += 1;
      out.push({
        id: `content-${row.id || 'item'}-${item.platform || added}`,
        material_type: 'image',
        file_url: url,
        name: typeof item.platformName === 'string' && item.platformName ? `${item.platformName}配图` : (row.title || '配图'),
        created_at: row.created_at ?? new Date().toISOString(),
        platform: item.platform,
        aspect_ratio: item.aspectRatio,
        ai_generated_label: typeof item.aiGeneratedLabel === 'string' ? item.aiGeneratedLabel : '',
      });
    }
    if (!added && typeof row.cover_url === 'string' && row.cover_url) {
      out.push({
        id: `content-${row.id || 'item'}-cover`,
        material_type: 'image',
        file_url: row.cover_url,
        name: row.title || '封面',
        created_at: row.created_at ?? new Date().toISOString(),
        ai_generated_label: '',
      });
    }
  }
  return out;
}

export function matchPlatformImage(images: PlatformImage[], platform: string): PlatformImage | undefined {
  const spec = specForPlatform(platform);
  if (!spec) return images.find((image) => image.platform === platform);
  return images.find((image) => image.platform === platform || specForPlatform(image.platform)?.id === spec.id);
}
