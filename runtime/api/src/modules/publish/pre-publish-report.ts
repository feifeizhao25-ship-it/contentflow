/**
 * 国内发布前体检报告：合规风险词、AI 标识、平台基础规则。
 * 只给人工确认用，不自动放行，也不代替审核。
 */
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { evaluateDomesticHighRiskRequest } from '../../common/domestic-high-risk-request';
import { canonicalPlatform } from '../../common/platform-canonical';
import { suggestionsForText } from '../ai/compliance-fix';
import { platformRule, platformTitleLimit } from '../ai/platform-adaptation';
import { prePublishChecklist } from './pre-publish-checklist';

export interface PrePublishReportItem {
  id: string;
  category: '合规风险词' | '人工智能生成标识' | '平台基础规则' | '高危违法输入';
  status: '通过' | '需处理' | '拦截';
  title: string;
  reason: string;
  suggestion: string;
}

export interface PrePublishReport {
  title: string;
  overall: '可人工确认' | '需处理' | '拦截';
  disclaimer: string;
  manualConfirmRequired: true;
  highRiskBlocked: boolean;
  items: PrePublishReportItem[];
}

const AI_LABEL_RE = /AI\s*生成|人工智能生成|本内容由\s*AI/;

export function buildPrePublishReport(input: { text?: string; title?: string; platform?: string; aiGenerated?: boolean; source?: string }): PrePublishReport {
  const text = String(input.text ?? '').trim();
  const title = String(input.title ?? '').trim();
  const platform = canonicalPlatform(input.platform || 'xhs') || 'xhs';
  const rule = platformRule(platform);
  const items: PrePublishReportItem[] = [];

  const highRisk = evaluateDomesticHighRiskRequest([title, text].filter(Boolean).join('\n'));
  if (highRisk.blocked) {
    items.push({
      id: 'high-risk',
      category: '高危违法输入',
      status: '拦截',
      title: '高危违法内容不能发布',
      reason: highRisk.hits.map((hit) => hit.reason).join('；') || '该内容涉及违法违规信息，不能代为发布。',
      suggestion: '请删除相关主题和正文后重新检查。此类请求不会送去生成，也不会扣减额度。',
    });
  }

  const compliance = evaluateDomesticContent(text || title);
  const suggestions = suggestionsForText(text || title).suggestions;
  if (!compliance.hits.length) {
    items.push({
      id: 'compliance-clear',
      category: '合规风险词',
      status: '通过',
      title: '未发现当前规则中的风险词或极限词',
      reason: '没有命中只说明这批规则没发现，不代表可以发布。',
      suggestion: '发布前仍需人工核对事实、授权和平台规则。',
    });
  } else {
    for (const hit of compliance.hits.slice(0, 12)) {
      const related = suggestions.find((item) => item.ruleId === hit.ruleId);
      items.push({
        id: `compliance-${items.length + 1}`,
        category: '合规风险词',
        status: hit.severity === 'block' ? '拦截' : '需处理',
        title: hit.severity === 'block' ? '发现必须修改的合规风险' : '发现需要人工复核的表述',
        reason: `${hit.reason}${hit.matchedTerms.length ? ` 涉及：${hit.matchedTerms.slice(0, 5).join('、')}` : ''}`,
        suggestion: related?.label || (hit.matchedTerms[0] ? `请改写或删除「${hit.matchedTerms[0]}」，换成可核验的具体说法。` : '请按风险原因改写后再检查。'),
      });
    }
  }

  const labelled = AI_LABEL_RE.test(text);
  const manual = input.aiGenerated === false || input.source === 'manual' || input.source === 'human';
  items.push({
    id: 'ai-generated-label',
    category: '人工智能生成标识',
    status: manual || labelled ? '通过' : '需处理',
    title: manual ? '手动创建内容无需人工智能生成标识' : labelled ? '已保留人工智能生成标识' : '缺少人工智能生成标识',
    reason: manual
      ? '这条内容是人工手写或手动创建，不适用人工智能生成标识要求。'
      : labelled
        ? '正文含有显式标识。复制、保存、发布时都不要删除或隐藏。'
        : '内容含人工智能生成合成成分时，必须保留显式标识。',
    suggestion: manual ? '按人工内容发布即可，不要误加生成标识。' : labelled ? '发布时把标识留在显眼位置。' : '请在正文开头补上「【本内容由 AI 生成】」。',
  });

  const titleLimit = platformTitleLimit(platform) || 50;
  const titleLen = [...title].length;
  items.push({
    id: 'platform-title-limit',
    category: '平台基础规则',
    status: title && titleLen > titleLimit ? '需处理' : '通过',
    title: `${rule.name}标题长度`,
    reason: title
      ? `当前标题 ${titleLen} 字，${rule.name}建议不超过 ${titleLimit} 字。`
      : `还没有标题。${rule.name}建议标题不超过 ${titleLimit} 字。`,
    suggestion: title && titleLen > titleLimit ? `请把标题缩短到 ${titleLimit} 字以内，不要新增未经核对的说法。` : '标题长度符合当前产品规则。',
  });

  const bodyLen = [...text].length;
  items.push({
    id: 'platform-body-limit',
    category: '平台基础规则',
    status: bodyLen > rule.maxChars ? '需处理' : '通过',
    title: `${rule.name}正文长度`,
    reason: `当前正文 ${bodyLen} 字，${rule.name}建议不超过 ${rule.maxChars} 字。`,
    suggestion: bodyLen > rule.maxChars ? `请按完整句子删减到 ${rule.maxChars} 字以内。` : `${rule.style}`,
  });

  for (const check of prePublishChecklist()) {
    if (check.id === 'ai-generated-label') continue;
    if (items.some((item) => item.title === check.label)) continue;
    items.push({
      id: check.id,
      category: check.id === 'compliance-risk-words' ? '合规风险词' : check.id === 'platform-basic-rules' ? '平台基础规则' : '人工智能生成标识',
      status: check.id === 'manual-confirm-publish' ? '需处理' : '通过',
      title: check.label,
      reason: check.detail,
      suggestion: check.id === 'manual-confirm-publish' ? '请人工确认后再亲自发布，系统不会自动代发。' : check.detail,
    });
  }

  const highRiskBlocked = items.some((item) => item.status === '拦截' && item.category === '高危违法输入');
  const blocked = items.some((item) => item.status === '拦截');
  const needsWork = items.some((item) => item.status === '需处理');
  return {
    title: '发布前体检报告',
    overall: highRiskBlocked || blocked ? '拦截' : needsWork ? '需处理' : '可人工确认',
    disclaimer: '这不是法律意见。体检通过也不等于可以自动发布，所有平台仍需人工确认后由你亲自发布。',
    manualConfirmRequired: true,
    highRiskBlocked,
    items,
  };
}
