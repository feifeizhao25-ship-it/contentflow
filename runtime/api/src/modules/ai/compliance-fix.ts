/**
 * 合规命中的本地改写与复检。
 *
 * 绝对化用语等规则类命中只走本地替换，不调用模型。
 * 复杂项可以另走 AI 改写，由调用方在模型已配置时计入额度；没配密钥时调用方返回「待配置」。
 * 依据状态固定为待审核：规则没有真人签署，界面不能写成已通过核对。
 */
import { AD_LAW_ART9_TERMS, AD_TERM_WHITELIST_CONTEXTS, evaluateDomesticContent, type DomesticComplianceHit, type DomesticComplianceResult } from '../../common/domestic-content-compliance';
import { matchCandidateRuleHits } from '../../common/domestic-candidate-rules';
import { resolveFenfaxiaKeys } from './domestic-model-router';

export const COMPLIANCE_BASIS_STATUS = '待审核' as const;
export const COMPLIANCE_FIX_MARKER = '（请改为可核验的具体说法）';
const AIGC_LABEL_LINE = '人工智能生成';

/** 规则类：本地替换表，不调用 AI。 */
export const LOCAL_ABSOLUTE_RULES = new Set([
  'CN-AD-ART9-3',
  'CN-AD-RISK-001',
  'CN-AD-SUPERLATIVE',
  'CN-AD-ABSOLUTE-GUARANTEE',
  'CN-AD-NET-ART9-3',
]);

export type FixAction = 'delete-term' | 'marker' | 'delete-sentence' | 'add-aigc-label' | 'ai-rewrite';

export interface FixSuggestion {
  id: string;
  ruleId: string;
  kind: 'local' | 'ai';
  action: FixAction;
  label: string;
  matchedText: string;
  risk: 'block' | 'review';
  clauseName: string;
  sourceUrl: string;
  checkedAt: string;
  basisStatus: typeof COMPLIANCE_BASIS_STATUS;
}

export function textRewriteConfigured(env: Record<string, string | undefined>): boolean {
  const keys = resolveFenfaxiaKeys(env);
  return Boolean(keys.deepseek || keys.dashscope || keys.ark);
}

export function complianceRewritePrompt(text: string, suggestion: FixSuggestion): string {
  return [
    '请改写下面的中文正文，只处理指出的风险表述。',
    '不要新增事实、数字、价格、承诺、人物或引用。',
    '不要删除已有的「AI 生成」或「人工智能生成」标识。',
    '禁止改写绝对值、绝对温度、绝对零度、绝对误差、绝对多数、绝对湿度、绝对压力、绝对高度等数学和科学专有名词。',
    '自定义禁用词必须整词替换，不得保留原词前缀或词干。',
    '严禁输出原生 LaTeX 数学语法，公式请改用 ≥、≤、×、÷、≠ 等纯文本符号。',
    '只输出改写后的正文，不要解释。',
    `需要处理的表述：${suggestion.matchedText || suggestion.label}`,
    `依据状态：${COMPLIANCE_BASIS_STATUS}。${suggestion.clauseName}`,
    '正文：',
    text,
  ].join('\n');
}

function formsOf(term: string): string[] {
  const entry = AD_LAW_ART9_TERMS.find((item) => item.term === term);
  const forms = entry ? [entry.term, ...entry.variants] : [term];
  return [...new Set(forms.filter(Boolean))].sort((a, b) => [...b].length - [...a].length);
}

function termPattern(term: string): RegExp {
  const chars = [...term].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(chars.join('[\\s\\u00b7\\u2022\\u30fb\\u200b_*~-]*'), 'gi');
}

function insideWhitelist(text: string, start: number, end: number, term: string): boolean {
  for (const ctx of AD_TERM_WHITELIST_CONTEXTS) {
    if (ctx.covers !== term) continue;
    let from = 0;
    while (from < text.length) {
      const at = text.indexOf(ctx.phrase, from);
      if (at < 0) break;
      if (start >= at && end <= at + ctx.phrase.length) return true;
      from = at + 1;
    }
  }
  return false;
}

function tidy(text: string): string {
  return text.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function replaceComplianceTerm(text: string, term: string, replacement: string): string {
  if (!term) return text;
  let current = text;
  for (const form of formsOf(term)) {
    current = current.replace(termPattern(form), (match, offset) => {
      if (insideWhitelist(current, offset, offset + match.length, term)) return match;
      return replacement;
    });
  }
  return tidy(current);
}

function deleteSentence(text: string, term: string): string {
  const forms = formsOf(term);
  const hit = (part: string) => forms.some((form) => part.includes(form));
  const parts = text.split(/(?<=[。！？!?\n])/);
  const kept = parts.filter((part) => !hit(part));
  if (kept.length === parts.length) return replaceComplianceTerm(text, term, '');
  return tidy(kept.join(''));
}

function baseOf(hit: DomesticComplianceHit, term: string) {
  return {
    ruleId: hit.ruleId,
    matchedText: term,
    risk: hit.severity,
    clauseName: hit.source,
    sourceUrl: hit.sourceUrl,
    checkedAt: hit.sourceRetrievedAt,
    basisStatus: COMPLIANCE_BASIS_STATUS,
  };
}

export function suggestionsForHit(hit: DomesticComplianceHit): FixSuggestion[] {
  const terms = (hit.matchedTerms ?? []).map((term) => term.trim()).filter(Boolean);
  const term = terms[0] ?? '';
  if (hit.ruleId === 'CN-AIGC-LABEL') {
    const matched = term || '数字人';
    return [
      { ...baseOf(hit, matched), id: `add-aigc-label:${hit.ruleId}`, kind: 'local', action: 'add-aigc-label', label: '在正文开头补上「人工智能生成」' },
      { ...baseOf(hit, matched), id: `ai-rewrite:${hit.ruleId}:${matched}`, kind: 'ai', action: 'ai-rewrite', label: '使用 AI 改写这一处（计入额度；未配置模型时为待配置）' },
    ];
  }
  if (!term) return [];
  const localRule = LOCAL_ABSOLUTE_RULES.has(hit.ruleId);
  const out: FixSuggestion[] = [
    { ...baseOf(hit, term), id: `delete-term:${hit.ruleId}:${term}`, kind: 'local', action: 'delete-term', label: `删去「${term}」` },
  ];
  if (localRule) {
    out.push({ ...baseOf(hit, term), id: `marker:${hit.ruleId}:${term}`, kind: 'local', action: 'marker', label: `将「${term}」改为「${COMPLIANCE_FIX_MARKER}」` });
  }
  out.push({ ...baseOf(hit, term), id: `delete-sentence:${hit.ruleId}:${term}`, kind: 'local', action: 'delete-sentence', label: `删除包含「${term}」的句子` });
  if (!localRule) {
    out.push({ ...baseOf(hit, term), id: `ai-rewrite:${hit.ruleId}:${term}`, kind: 'ai', action: 'ai-rewrite', label: '使用 AI 改写这一处（计入额度；未配置模型时为待配置）' });
  }
  return out.slice(0, 3);
}

export function buildComplianceSuggestions(hits: readonly DomesticComplianceHit[]): FixSuggestion[] {
  const seen = new Set<string>();
  const out: FixSuggestion[] = [];
  for (const hit of hits) {
    for (const suggestion of suggestionsForHit(hit)) {
      if (seen.has(suggestion.id)) continue;
      seen.add(suggestion.id);
      out.push(suggestion);
    }
  }
  return out;
}

export function suggestionsForText(text: string): { result: DomesticComplianceResult; candidates: DomesticComplianceHit[]; suggestions: FixSuggestion[] } {
  const result = evaluateDomesticContent(text);
  const candidates = matchCandidateRuleHits(text);
  return { result, candidates, suggestions: buildComplianceSuggestions([...result.hits, ...candidates]) };
}

export function applySuggestionToText(text: string, suggestion: FixSuggestion): string {
  if (suggestion.action === 'add-aigc-label') {
    if (/人工智能生成|AI\s*生成/.test(text)) return text;
    return tidy(`${AIGC_LABEL_LINE}\n${text}`);
  }
  if (suggestion.action === 'ai-rewrite') return text;
  if (suggestion.action === 'delete-term') return replaceComplianceTerm(text, suggestion.matchedText, '');
  if (suggestion.action === 'marker') return replaceComplianceTerm(text, suggestion.matchedText, COMPLIANCE_FIX_MARKER);
  if (suggestion.action === 'delete-sentence') return deleteSentence(text, suggestion.matchedText);
  return text;
}

export function applyLocalComplianceFix(text: string, suggestionId: string):
  | { ok: true; text: string; suggestion: FixSuggestion; before: DomesticComplianceResult; after: DomesticComplianceResult; suggestions: FixSuggestion[] }
  | { ok: false; reason: string } {
  const before = suggestionsForText(text);
  const suggestion = before.suggestions.find((item) => item.id === suggestionId);
  if (!suggestion) return { ok: false, reason: '没有这条改写建议，请先重新检查' };
  if (suggestion.kind === 'ai' || suggestion.action === 'ai-rewrite') return { ok: false, reason: '这一条需要使用 AI 改写' };
  const next = applySuggestionToText(text, suggestion);
  const after = suggestionsForText(next);
  return { ok: true, text: next, suggestion, before: before.result, after: after.result, suggestions: after.suggestions };
}

export interface ComplianceRecheckStore {
  activityLog: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
  content: { findFirst(args: { where: { id: string; tenant_id: string }; select: { id: true } }): Promise<{ id: string } | null> };
  reviewLog: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
}

export async function writeComplianceRecheck(
  prisma: ComplianceRecheckStore | undefined,
  input: {
    tenantId?: string;
    userId?: string;
    contentId?: string;
    suggestion: FixSuggestion;
    beforeLevel: string;
    afterLevel: string;
    ruleSetVersion: string;
  },
): Promise<{ written: boolean; reviewLog: boolean }> {
  if (!prisma || !input.tenantId || !input.userId) return { written: false, reviewLog: false };
  const contentId = input.contentId && /^[0-9a-f-]{36}$/i.test(input.contentId) ? input.contentId : undefined;
  let owned: { id: string } | null = null;
  if (contentId) {
    owned = await prisma.content.findFirst({ where: { id: contentId, tenant_id: input.tenantId }, select: { id: true } });
  }
  await prisma.activityLog.create({
    data: {
      tenant_id: input.tenantId,
      user_id: input.userId,
      action: 'compliance.recheck',
      resource_type: 'content',
      resource_id: owned?.id ?? null,
      details: {
        suggestionId: input.suggestion.id,
        ruleId: input.suggestion.ruleId,
        action: input.suggestion.action,
        beforeLevel: input.beforeLevel,
        afterLevel: input.afterLevel,
        ruleSetVersion: input.ruleSetVersion,
        basisStatus: COMPLIANCE_BASIS_STATUS,
      },
    },
  });
  if (!owned) return { written: true, reviewLog: false };
  await prisma.reviewLog.create({
    data: {
      content_id: owned.id,
      reviewer_id: input.userId,
      action: 'compliance_recheck',
      comment: `一键替换后复检：${input.beforeLevel} → ${input.afterLevel}（${input.suggestion.label}）`,
      changes: {
        suggestionId: input.suggestion.id,
        ruleId: input.suggestion.ruleId,
        beforeLevel: input.beforeLevel,
        afterLevel: input.afterLevel,
        basisStatus: COMPLIANCE_BASIS_STATUS,
      },
    },
  });
  return { written: true, reviewLog: true };
}
