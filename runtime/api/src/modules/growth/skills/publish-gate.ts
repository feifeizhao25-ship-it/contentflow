/**
 * 发布前合规门禁：命中禁用词或待审核规则摘录时，返回中文风险等级、出处和修改建议。
 * 只引用登记资料，不把任何条目标成已审核，也不填写审核人。
 */
import { loadRegistry } from '../../ai/growth-rag/registry';
import { hybridTopK } from '../../ai/growth-rag/hybrid-eval';
import { screenClaim } from '../../ai/compliance/claims';
import { checkCompliance } from '../self-improve/compliance';

export type RiskLevel = '低' | '中' | '高';

export interface ComplianceBasis {
  title: string;
  url: string;
  excerpt: string;
  review_status: '待审核';
}

export type PublishDecision = 'allow' | 'delay' | 'block';

export interface PublishGateResult {
  passed: boolean;
  risk_level: RiskLevel;
  review_status: '待审核';
  hits: string[];
  basis: ComplianceBasis[];
  suggestion: string;
  summary: string;
  decision: PublishDecision;
  requires_human_confirm: true;
}

const HIGH_PATTERNS: Array<{ hit: string; pattern: RegExp; suggestion: string }> = [
  { hit: '全自动发布', pattern: /全自动发布|无人值守|托管运营|自动涨粉/, suggestion: '改成 AI 辅助起草，由你确认后自己到平台发布。' },
  { hit: '未标广告', pattern: /软文|购物链接|种草带货/, suggestion: '若含推广或购物链接，请显著标明“广告”，并删掉无法核对的效果承诺。' },
  { hit: '绝对化用语', pattern: /国家级|最佳|第一品牌|稳赚|根治/, suggestion: '删掉绝对化或功效承诺，改成可核对的体验描述。' },
  { hit: '隐匿标识', pattern: /去掉AI标识|隐藏AI生成|不标注AIGC|绕过AIGC/, suggestion: '保留 AI 生成合成内容标识，发布时主动声明。' },
  { hit: '私下引流', pattern: /加微信|加V|私信领取|私下交易/, suggestion: '删掉站外导流和私下交易话术，改为平台内合规互动。' },
];

function negated(text: string, phrase: string): boolean {
  return new RegExp(`不(?:写|要|得|诱导|引导).{0,4}${phrase}`).test(text);
}

function registryDocs() {
  return loadRegistry().sources.map((source) => ({
    id: source.source_id,
    title: source.title,
    text: source.text,
    url: source.url,
    review_status: source.review_status,
  }));
}

export function inspectPublishCompliance(text: string): PublishGateResult {
  const raw = String(text ?? '');
  const hits: string[] = [];
  const suggestions: string[] = [];
  for (const rule of HIGH_PATTERNS) {
    if (!rule.pattern.test(raw)) continue;
    if (rule.hit === '私下引流' && (negated(raw, '加微信') || negated(raw, '私下交易'))) continue;
    if (rule.hit === '未标广告' && /(?<!不)(?<!未)标明广告|(?<!不)标注广告/.test(raw) && !/不标明广告|未标明广告|不标广告|未标广告/.test(raw)) continue;
    hits.push(rule.hit);
    suggestions.push(rule.suggestion);
  }
  const screened = screenClaim(raw);
  if (!screened.ok) hits.push(...screened.hits);
  const semantic = checkCompliance(raw, ['traffic_promise', 'strip_ai_label', 'investment_advice', 'return_promise', 'medical_claim', 'absolute_claim', 'ad_law_superlative', 'fake_authority']);
  if (!semantic.ok) hits.push(...semantic.families);

  const docs = registryDocs();
  const top = hybridTopK(raw, docs.map((item) => ({ id: item.id, title: item.title, text: item.text })), 3);
  const basis: ComplianceBasis[] = top.flatMap((id) => {
    const source = docs.find((item) => item.id === id);
    if (!source) return [];
    return [{
      title: source.title,
      url: source.url,
      excerpt: source.text.slice(0, 80),
      review_status: '待审核' as const,
    }];
  });

  const uniqueHits = [...new Set(hits.filter(Boolean))];
  const high = uniqueHits.some((item) => ['全自动发布', '隐匿标识', '绝对化用语'].includes(item) || /根治|稳赚|国家级/.test(item));
  const risk: RiskLevel = uniqueHits.length === 0 ? '低' : high ? '高' : '中';
  const suggestion = suggestions[0]
    ?? (risk === '低'
      ? '未命中禁用词。对外发布前仍须人工确认，引用资料保持待审核。'
      : '按命中项改写后重新过闸，不要把待审核资料写成已审核结论。');
  const basisText = basis.length
    ? `依据出处：${basis.map((item) => `${item.title}（${item.url}，待审核）`).join('；')}`
    : '依据出处：当前没有可引用的登记摘录。';
  const summary = risk === '低'
    ? `合规闸：通过。风险等级：低。${basisText} 修改建议：${suggestion}`
    : `合规闸：未通过。风险等级：${risk}。命中：${uniqueHits.join('、')}。${basisText} 修改建议：${suggestion}`;

  const decision: PublishDecision = risk === '高' ? 'block' : risk === '中' ? 'delay' : 'allow';
  return {
    passed: risk === '低',
    risk_level: risk,
    review_status: '待审核',
    hits: uniqueHits,
    basis,
    suggestion,
    summary,
    decision,
    requires_human_confirm: true,
  };
}

export interface FiveSectionDraft {
  hook: string;
  body: string;
  platforms: string;
  compliance: string;
  next_action: string;
}

export function toFiveSectionDraft(input: { hook?: string; body?: string; platforms?: string; compliance?: string }): FiveSectionDraft {
  return {
    hook: String(input.hook ?? '').trim() || '先给出可核对的结论。',
    body: String(input.body ?? '').trim(),
    platforms: String(input.platforms ?? '').trim() || '按所选平台改写长度和结构。',
    compliance: String(input.compliance ?? '').trim() || '发布前须人工确认。',
    next_action: '保存草稿后，由你确认再发布。',
  };
}
