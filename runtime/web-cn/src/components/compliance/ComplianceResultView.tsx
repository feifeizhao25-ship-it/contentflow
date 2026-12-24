'use client';

import React, { useState } from 'react';
import { Alert, Button } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { complianceColumns, parseCompliance, type ComplianceHitView, type ComplianceSuggestionView, type ComplianceView } from '@/lib/compliance-view';

function riskLabel(severity: 'block' | 'review'): string {
  return severity === 'block' ? '拦截' : '需复核';
}

function httpsUrl(value: string | undefined): string | null {
  if (!value || !/^https:\/\//i.test(value)) return null;
  return value;
}

function HitDetails({ hit, suggestions, busy, onApply }: {
  hit: ComplianceHitView;
  suggestions: ComplianceSuggestionView[];
  busy: boolean;
  onApply?: (suggestion: ComplianceSuggestionView) => void;
}) {
  const href = httpsUrl(hit.sourceUrl);
  const related = suggestions.filter((item) => item.ruleId === hit.ruleId && (!hit.matchedTerms?.length || !item.matchedText || hit.matchedTerms.includes(item.matchedText)));
  return (
    <article data-testid="compliance-hit" className="rounded-lg border border-zinc-200 bg-white p-3 text-sm">
      <p className="m-0 font-medium">风险等级：{riskLabel(hit.severity)}</p>
      {hit.matchedTerms?.length ? <p className="m-0 mt-1">命中原文：{hit.matchedTerms.join('、')}</p> : null}
      <p className="m-0 mt-1">{hit.reason}</p>
      <details className="mt-1">
        <summary className="cursor-pointer text-indigo-700">查看依据</summary>
        {hit.source ? <p className="m-0 mt-1">依据：{hit.source}</p> : null}
        {href ? <p className="m-0 mt-1"><a href={href} target="_blank" rel="noreferrer">出处</a></p> : null}
      </details>
      <p className="m-0 mt-1">{hit.sourceRetrievedAt ? `核对日期：${hit.sourceRetrievedAt.slice(0, 10)}` : '还没有核对日期'}</p>
      <p className="m-0 mt-1">依据状态：待审核</p>
      {hit.label ? <p className="m-0 mt-1">{hit.label}</p> : null}
      {onApply && related.length ? (
        <div className="mt-2 flex flex-col items-start gap-2">
          {related.slice(0, 3).map((suggestion) => (
            <Button key={suggestion.id} size="small" disabled={busy} onClick={() => onApply(suggestion)}>
              {suggestion.label}
            </Button>
          ))}
        </div>
      ) : null}
    </article>
  );
}

/** 三栏：发现的问题、已检查没问题、这一项没有检查。免责声明每次都显示。可编辑时提供一键替换。 */
export function ComplianceResultView({
  view,
  text,
  contentId,
  onFixed,
}: {
  view: ComplianceView;
  text?: string;
  contentId?: string;
  onFixed?: (next: { text: string; view: ComplianceView | null }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const blocked = view.level === 'violation';
  const risk = view.level === 'risk';
  const columns = complianceColumns(view);
  const suggestions = view.suggestions ?? [];
  const editable = Boolean(onFixed && typeof text === 'string');

  const apply = async (suggestion: ComplianceSuggestionView) => {
    if (!editable || typeof text !== 'string' || !onFixed) return;
    setBusy(true);
    try {
      const path = suggestion.kind === 'ai' ? '/ai/compliance/ai-rewrite' : '/ai/compliance/apply-fix';
      const res = await apiClient.post<any>(path, {
        text,
        suggestionId: suggestion.id,
        ...(contentId ? { contentId } : {}),
        requestId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `fix-${Date.now()}`,
      });
      if (res?.available === false) {
        message.info(typeof res.notice === 'string' && res.notice ? res.notice : '待配置');
        return;
      }
      const nextText = typeof res?.text === 'string' ? res.text : text;
      const nextView = parseCompliance(res?.check ?? res);
      onFixed({ text: nextText, view: nextView });
      if (res?.record && res.record.written === false) message.warning('正文已替换并完成复检，但审核记录没有写入');
      else message.success(suggestion.kind === 'ai' ? '已用 AI 改写并完成复检' : '已替换并完成复检');
    } catch (error) {
      message.error(safeErrorText(error, '替换失败，请稍后重试'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Alert
      data-testid="compliance-result"
      data-level={view.level}
      className="mt-3"
      type={blocked ? 'error' : risk ? 'warning' : 'info'}
      showIcon
      message={blocked ? '明确违规，不能发布' : risk ? '可能有风险，发布前请自行核对' : '这批规则未发现明确违规'}
      description={(
        <div className="space-y-3">
          {view.disclaimer && <p data-testid="compliance-disclaimer" className="m-0">{view.disclaimer}</p>}
          <section>
            <p className="m-0 font-bold">发现的问题</p>
            {columns.found.length ? columns.found.map((line) => <p key={line} className="m-0">{line}</p>) : <p className="m-0">这批已启用的规则没有命中。</p>}
          </section>
          {(view.hits.length > 0 || view.candidateHits.length > 0) && (
            <div data-testid="compliance-fix" className="space-y-2">
              {view.hits.map((hit, index) => (
                <HitDetails key={`${hit.ruleId}-${index}`} hit={hit} suggestions={suggestions} busy={busy} onApply={editable ? apply : undefined} />
              ))}
              {view.candidateHits.map((hit, index) => (
                <HitDetails key={`candidate-${hit.ruleId}-${index}`} hit={{ ...hit, label: hit.label || '候选规则，待审核，不构成已通过' }} suggestions={suggestions} busy={busy} onApply={editable ? apply : undefined} />
              ))}
            </div>
          )}
          <section>
            <p className="m-0 font-bold">已检查没问题</p>
            <p className="m-0">{columns.checkedSummary}</p>
          </section>
          <section data-testid="compliance-not-checked">
            <p className="m-0 font-bold">这一项没有检查</p>
            {columns.missed.length ? (
              <ul className="mb-0 pl-4">
                {columns.missed.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : <p className="m-0">接口没有返回未检查清单。</p>}
          </section>
        </div>
      )}
    />
  );
}
