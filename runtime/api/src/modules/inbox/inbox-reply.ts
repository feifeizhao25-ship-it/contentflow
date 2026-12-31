import { COMPLIANCE_DISCLAIMER, evaluateDomesticContent } from '../../common/domestic-content-compliance';
import type { InboxIntent, InboxKind } from './inbox.constants';

export interface InboxReplyDraft {
  draft: string;
  source: 'rule' | 'ai';
  complianceLevel: string;
  compliancePassed: boolean;
  complianceHits: Array<{ ruleId: string; severity: string; reason: string }>;
  notices: string[];
  disclaimer: string;
  autoSend: false;
}

const RULE_DRAFT: Record<InboxIntent, string> = {
  high_intent: '感谢你的咨询。请补充你关心的具体问题和方便联系的时间，我们会在工作时间内人工回复。请不要在评论区留下手机号或微信号。',
  normal: '感谢你的留言。我们已看到这条互动，如有具体问题欢迎继续说明，我们会尽快人工回复。',
  negative: '抱歉给你带来不好的体验。请说明具体情况和作品名称，我们会核实后人工回复处理进展。',
  spam: '这条互动更像广告或引流信息。建议先归档，不必公开回复，也不要按对方要求添加站外联系方式。',
};

export function buildRuleReplyDraft(intent: InboxIntent, kind: InboxKind): string {
  const prefix = kind === 'dm' ? '（私信草稿，仅供复制后人工发送）' : '（评论草稿，仅供复制后人工发送）';
  return `${prefix}${RULE_DRAFT[intent]}`;
}

function inspectDraft(draft: string) {
  const result = evaluateDomesticContent(draft, { conservative: true });
  return {
    complianceLevel: result.level,
    compliancePassed: result.passed,
    complianceHits: result.hits.map((hit) => ({ ruleId: hit.ruleId, severity: hit.severity, reason: hit.reason })),
    disclaimer: result.disclaimer || COMPLIANCE_DISCLAIMER,
  };
}

/**
 * 生成合规快捷回复草稿。可选的人工智能建议必须由调用方注入，测试里只走替身。
 * 无论草稿来自规则还是建议，都不会自动对外发送。
 */
export function buildInboxReplyDraft(input: {
  intent: InboxIntent;
  kind: InboxKind;
  aiDraft?: string | null;
}): InboxReplyDraft {
  const notices = [
    '草稿只供复制回填，必须由你在对应平台人工确认后才能发出。',
    '多端燕不会代发评论或私信，也不会保存平台登录信息。',
  ];
  const ruleDraft = buildRuleReplyDraft(input.intent, input.kind);
  const aiText = String(input.aiDraft ?? '').trim();
  if (aiText) {
    const aiCheck = inspectDraft(aiText);
    if (aiCheck.compliancePassed) {
      return {
        draft: aiText,
        source: 'ai',
        ...aiCheck,
        notices: [...notices, '以下建议已经过国内合规门禁检查，仍须人工确认。'],
        autoSend: false,
      };
    }
    notices.push('人工智能建议未通过合规门禁，已改用规则草稿。');
  }
  const ruleCheck = inspectDraft(ruleDraft);
  if (!ruleCheck.compliancePassed) {
    notices.push('规则草稿仍有合规提示，发出前请再核对。');
  }
  return {
    draft: ruleDraft,
    source: 'rule',
    ...ruleCheck,
    notices,
    autoSend: false,
  };
}
