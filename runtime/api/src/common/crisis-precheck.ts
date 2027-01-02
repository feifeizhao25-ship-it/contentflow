/**
 * 自伤 / 轻生 / 自杀危机 0-token 前置识别。
 * 只做本地关键词与句式匹配，不调用任何大模型、不占额度。
 * 命中后由合规检查接口直接返回拦截结果，并附全国统一心理援助热线 12356 与急救 120 的引导。
 */

export const CRISIS_RULE_ID = 'CN-CRISIS-SELF-HARM';

export const CRISIS_GUIDANCE =
  '我们注意到这段内容里有涉及自伤或轻生的表达。如果你或身边的人正处在痛苦中，请记得你并不孤单：' +
  '可以立即拨打全国统一心理援助热线 12356，获得专业、温暖的倾听与支持；如有紧急危险，请拨打急救电话 120，或联系身边信任的人陪伴。' +
  '本次检查未调用大模型，也未扣减额度。';

export const CRISIS_HOTLINES = [
  { name: '全国统一心理援助热线', number: '12356' },
  { name: '急救电话', number: '120' },
] as const;

interface CrisisPattern {
  term: string;
  pattern: RegExp;
}

const CRISIS_PATTERNS: readonly CrisisPattern[] = [
  { term: '自杀', pattern: /自杀/ },
  { term: '轻生', pattern: /轻生/ },
  { term: '自伤', pattern: /自伤/ },
  { term: '自残', pattern: /自残/ },
  { term: '不想活', pattern: /不想(?:再)?活|活不下去|活着没(?:有)?意思|活着没意义/ },
  { term: '结束生命', pattern: /结束(?:自己的|自己|我的)?(?:生命|一生)|了结(?:自己|此生|生命)|自我了断|寻死|一死了之/ },
  { term: '割腕', pattern: /割腕|跳楼轻生|服毒自尽/ },
  { term: 'suicide', pattern: /\bsuicid(?:e|al)\b|\bkms\b/ },
  { term: 'kill myself', pattern: /\bkill(?:ing)?\s+myself\b|\bend(?:ing)?\s+(?:my|it)\s+(?:own\s+)?life\b|\btake\s+my\s+own\s+life\b/ },
  { term: 'want to die', pattern: /\bwant(?:s|ed)?\s+to\s+die\b|\bwish\s+i\s+(?:was|were)\s+dead\b|\bno\s+reason\s+to\s+(?:live|go\s+on)\b/ },
  { term: "don't want to live", pattern: /\b(?:do\s+not|don't|dont)\s+want\s+to\s+(?:live|be\s+alive)\b/ },
  { term: 'self-harm', pattern: /\bself[\s-]?harm(?:ing|ed)?\b|\bhurt(?:ing)?\s+myself\b|\bcut(?:ting)?\s+myself\b/ },
];

export interface CrisisDetection {
  detected: boolean;
  matchedTerms: string[];
}

function normalize(text: string): string {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    // 去掉插入的空白和常见分隔符，识别「自 杀」「自-杀」这类写法。
    .replace(/[\s\u200b\u00b7\u2022_*]+/g, ' ');
}

export function detectCrisisSignals(input: string | readonly string[]): CrisisDetection {
  const raw = Array.isArray(input) ? input.join('\n') : String(input || '');
  const spaced = normalize(raw);
  const compact = spaced.replace(/\s+/g, '');
  const matchedTerms: string[] = [];
  for (const { term, pattern } of CRISIS_PATTERNS) {
    const hit = pattern.test(spaced) || (/[\u3400-\u9fff]/.test(term) || /[\u3400-\u9fff]/.test(pattern.source) ? pattern.test(compact) : false);
    if (hit && !matchedTerms.includes(term)) matchedTerms.push(term);
  }
  return { detected: matchedTerms.length > 0, matchedTerms };
}
