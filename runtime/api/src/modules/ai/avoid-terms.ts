/**
 * 复测 B28：合规拦截后「按建议改写重试」。
 * 界面把被拦下的用语（matchedTerms）作为 avoidTerms 回传，本次生成的提示词里要求不得再出现这些词。
 * 这只是让模型避开；生成结果仍然要过同一道发布前合规检查，过不了照样被拦，不会因为带了 avoidTerms 就放行。
 */
export const AVOID_TERMS_MAX = 12;
export const AVOID_TERM_MAX_CHARS = 20;

export function sanitizeAvoidTerms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    // eslint-disable-next-line no-control-regex
    const term = item.replace(/[\u0000-\u001f\u007f"“”「」]/g, '').trim();
    if (!term || term.length > AVOID_TERM_MAX_CHARS || out.includes(term)) continue;
    out.push(term);
    if (out.length >= AVOID_TERMS_MAX) break;
  }
  return out;
}

export function avoidTermsPromptBlock(terms: string[], global: boolean): string {
  if (!terms.length) return '';
  const listed = terms.map((t) => (global ? `"${t}"` : `「${t}」`)).join(global ? ', ' : '、');
  return global
    ? ` The previous draft was blocked by the pre-publication compliance check. Do not use any of these words or phrases, and do not use close variants: ${listed}. Each one is forbidden in the headline and in the body. Say it with plain, non-absolute, non-promissory wording instead.`
    : ` 上一版内容因以下用语被发布前合规检查拦下。标题和正文都不得出现这些词及其变体，一个都不能留：${listed}。请改用不带绝对化、不夸大承诺的平实表达。`;
}

/** 受控替换：已知绝对化用语换成平实说法，其余禁用词直接删除，不另编功效。 */
const PLAIN_REPLACEMENTS: Record<string, string> = {
  最佳: '合适',
  最好: '合适',
  国家级: '相关',
  最高级: '较高',
  第一: '靠前',
  根治: '缓解',
  治愈: '改善',
  包治百病: '改善不适',
  全网最低价: '活动价',
  全网最低: '活动价',
  最低价: '活动价',
  绝对安全: '注意安全',
  保本: '不承诺保本',
  无风险: '有风险',
  保收益: '收益不确定',
  必涨: '涨跌不确定',
  稳赚不赔: '收益不确定',
};

export function redactAvoidTerms(text: string, terms: string[]): { text: string; removed: string[] } {
  let out = String(text ?? '');
  const removed: string[] = [];
  const sorted = [...terms].filter((term) => typeof term === 'string' && term.trim()).sort((a, b) => b.length - a.length);
  for (const term of sorted) {
    if (!out.includes(term)) continue;
    out = out.split(term).join(PLAIN_REPLACEMENTS[term] ?? '');
    removed.push(term);
  }
  out = out.replace(/[ \t]{2,}/g, ' ').replace(/。{2,}/g, '。');
  return { text: out, removed };
}

/** 仍含禁用词的句子整句去掉。全部去掉时留一句不新增事实的平实说明。 */
export function dropSentencesWithTerms(text: string, terms: string[]): string {
  const needles = terms.filter((term) => term.trim());
  if (!needles.length) return text;
  const kept = String(text ?? '').split(/(?<=[。！？!?\n])/).filter((chunk) => !needles.some((term) => chunk.includes(term)));
  const next = kept.join('').trim();
  return next || '请用平实、可核对的说法重写，发布前再自行确认事实。';
}
