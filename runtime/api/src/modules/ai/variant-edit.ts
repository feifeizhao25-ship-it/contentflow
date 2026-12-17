/**
 * 单平台改写。语气调整只改已有用词，不新增事实。
 * 模型未配置时走本地规则，额度为 0。
 */
import { stripDomesticPlatformPrefix } from '../../common/platform-prefix';
import { adaptBodyForPlatform, platformRule, platformTitleLimit, shortenToLimit, type PlatformVariant } from './platform-adaptation';
import { balanceQuotes } from './quote-balance';

export type VariantTone = 'colloquial' | 'professional' | 'shorter';

const COLLOQUIAL: Array<[RegExp, string]> = [[/因此/g, '所以'], [/然而/g, '不过'], [/此外/g, '另外']];
const PROFESSIONAL: Array<[RegExp, string]> = [[/所以/g, '因此'], [/不过/g, '然而'], [/另外/g, '此外']];

export function retoneText(text: string, tone: VariantTone): string {
  if (tone === 'shorter') {
    const parts = text.split(/(?<=[。！？\n])/);
    if (parts.length < 2) return text.slice(0, Math.max(1, Math.ceil(text.length * 0.6)));
    return parts.slice(0, Math.max(1, Math.ceil(parts.length / 2))).join('').trim();
  }
  const pairs = tone === 'colloquial' ? COLLOQUIAL : PROFESSIONAL;
  return pairs.reduce((current, [pattern, next]) => current.replace(pattern, next), text);
}

export function adaptOnePlatform(body: string, platform: string, topic = '', tone?: VariantTone, title = ''): PlatformVariant & { max_chars: number; max_title: number; tag_limit: number; unofficial: true } {
  const source = tone ? retoneText(body, tone) : body;
  const variant = adaptBodyForPlatform(source, platform, topic);
  const rule = platformRule(platform);
  const maxTitle = platformTitleLimit(platform);
  const supplied = stripDomesticPlatformPrefix(String(title ?? '').trim());
  const base = supplied || stripDomesticPlatformPrefix(variant.title);
  const titleChars = [...base];
  const nextTitle = balanceQuotes(maxTitle > 0 && titleChars.length > maxTitle ? shortenToLimit(base, maxTitle) : base);
  if (nextTitle !== String(title ?? '').trim() && nextTitle) {
    variant.notes = [...variant.notes, globalNote(maxTitle)];
  }
  return { ...variant, title: nextTitle, max_chars: rule.maxChars, max_title: maxTitle, tag_limit: rule.tags, unofficial: true };
}

function globalNote(limit: number): string {
  return process.env.MARKET_REGION === 'global'
    ? `Title shortened to ${limit} characters without adding words.`
    : `标题已改到 ${limit} 字以内，没有新增用词。`;
}

export function countVariantSignals(body: string) {
  const hashtags = body.match(/#[^\s#]{1,30}/g) ?? [];
  const labelKept = /AI\s*生成|人工智能生成|本内容由 AI 生成/.test(body);
  return { charCount: body.length, hashtagCount: hashtags.length, labelKept };
}
