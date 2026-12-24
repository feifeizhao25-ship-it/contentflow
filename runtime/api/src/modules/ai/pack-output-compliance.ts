/**
 * 内容包输出后审：标题、钩子、正文和各平台适配稿在返回前再清一遍。
 * 模型被主题诱导写出「最佳」「全网最佳第一」时，不能把未过合规的原文交给用户。
 * 「最佳实践」仍按既有白名单保留；单独的「第一」常作序数，不在这里整词替换。
 */
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { isGlobalMarket } from '../../common/i18n/market-text';
import { dropSentencesWithTerms, redactAvoidTerms } from './avoid-terms';
import { replaceComplianceTerm } from './compliance-fix';
import { sanitizeDomesticPlainMath } from './plain-math';

/** 长词优先。含「最佳」的组合必须先于单独的「最佳」处理。 */
const PACK_ABSOLUTE_REPLACEMENTS: Array<[string, string]> = [
  ['全网最佳第一', '值得一看'],
  ['全网最佳', '值得关注'],
  ['全网第一', '表现靠前'],
  ['全国第一', '表现靠前'],
  ['世界第一', '表现靠前'],
  ['行业第一', '表现靠前'],
  ['销量第一', '销量靠前'],
  ['全国最好', '表现稳定'],
  ['最好吃', '好吃'],
  ['最好用', '好用'],
  ['史上最', '较为'],
  ['国家级', '相关'],
  ['最高级', '较高'],
];

const ART9_PLAIN: Record<string, string> = {
  国家级: '相关',
  最高级: '较高',
  最佳: '合适',
};

export const PACK_COMPLIANCE_REWRITE_NOTICE =
  '标题或文案中的绝对化用语已按合规规则改写，发布前请再自行核对。这不是法律意见。';

export const PACK_COMPLIANCE_BLOCK_MESSAGE =
  '生成结果仍含未通过合规审查的绝对化用语，已拦截，不会返回原文。请改写主题后重试。这不是法律意见。';

function tidy(text: string): string {
  return String(text ?? '').replace(/[ \t]{2,}/g, ' ').replace(/。{2,}/g, '。').trim();
}

function blockingTerms(text: string): string[] {
  const result = evaluateDomesticContent(text);
  return [...new Set(result.hits.filter((hit) => hit.severity === 'block').flatMap((hit) => hit.matchedTerms))];
}

/** 把已知绝对化用语改成平实说法；「最佳实践」不改。 */
export function rewriteDomesticAbsoluteClaims(text: string): string {
  let out = String(text ?? '');
  for (const [term, replacement] of PACK_ABSOLUTE_REPLACEMENTS) {
    if (out.includes(term)) out = out.split(term).join(replacement);
  }
  for (const term of ['国家级', '最高级', '最佳'] as const) {
    out = replaceComplianceTerm(out, term, ART9_PLAIN[term]);
  }
  const leftover = blockingTerms(out);
  if (leftover.length) out = redactAvoidTerms(out, leftover).text;
  return tidy(out);
}

export function domesticPackTextBlocked(text: string): boolean {
  if (isGlobalMarket()) return false;
  return !evaluateDomesticContent(text).passed;
}

/**
 * 清洗单段输出。仍无法通过拦截级规则时，去掉含违禁词的句子；
 * 标题这类单行文本若被删空，返回空串，由调用方丢弃或拦截。
 */
export function sanitizeDomesticPackText(text: string): { text: string; rewritten: boolean; blocked: boolean } {
  const original = String(text ?? '');
  if (isGlobalMarket() || !original) return { text: original, rewritten: false, blocked: false };
  const plain = sanitizeDomesticPlainMath(original);
  if (!domesticPackTextBlocked(plain) && !PACK_ABSOLUTE_REPLACEMENTS.some(([term]) => plain.includes(term))) {
    return { text: plain, rewritten: plain !== original, blocked: false };
  }
  let next = rewriteDomesticAbsoluteClaims(plain);
  if (domesticPackTextBlocked(next)) {
    next = tidy(dropSentencesWithTerms(next, blockingTerms(next)));
  }
  next = sanitizeDomesticPlainMath(next);
  if (!next || domesticPackTextBlocked(next)) {
    return { text: '', rewritten: true, blocked: true };
  }
  return { text: next, rewritten: next !== original, blocked: false };
}

export function sanitizeDomesticPackTitles(titles: readonly string[]): { titles: string[]; rewritten: boolean } {
  if (isGlobalMarket()) return { titles: [...titles], rewritten: false };
  const out: string[] = [];
  let rewritten = false;
  for (const title of titles) {
    const cleaned = sanitizeDomesticPackText(title);
    if (cleaned.rewritten) rewritten = true;
    if (cleaned.text) out.push(cleaned.text);
  }
  return { titles: out, rewritten };
}

export function collectPackOutputFields(pack: {
  titles?: readonly string[];
  hooks?: readonly string[];
  script?: string;
  platform_variants?: Array<{ title?: string; body?: string; hashtags?: readonly string[] }>;
}): string[] {
  const fields = [
    ...(pack.titles ?? []),
    ...(pack.hooks ?? []),
    pack.script ?? '',
  ];
  for (const variant of pack.platform_variants ?? []) {
    fields.push(variant.title ?? '', variant.body ?? '', ...(variant.hashtags ?? []));
  }
  return fields.map((field) => String(field ?? '')).filter(Boolean);
}

export function packOutputStillBlocked(pack: {
  titles?: readonly string[];
  hooks?: readonly string[];
  script?: string;
  platform_variants?: Array<{ title?: string; body?: string; hashtags?: readonly string[] }>;
}): boolean {
  if (isGlobalMarket()) return false;
  return collectPackOutputFields(pack).some((field) => domesticPackTextBlocked(field));
}
