'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, Lightbulb, ListChecks, Sparkles } from 'lucide-react';
import { FormulaText, hasFormula } from '@/components/content/FormulaText';
import { IconTile, StatusPill } from '@/components/ui/cn-kit';

export interface StructuredPoint {
  title: string;
  detail?: string;
}

function parsePoints(text: string): { conclusion: string; points: StructuredPoint[]; rest: string } {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { conclusion: '', points: [], rest: '' };
  const conclusion = lines[0].replace(/^#+\s*/, '').replace(/^\*+|\*+$/g, '');
  const points: StructuredPoint[] = [];
  const rest: string[] = [];
  for (const line of lines.slice(1)) {
    const bullet = line.match(/^([-*•]|\d+[.)、])\s+(.*)$/);
    const heading = line.match(/^#{1,3}\s+(.*)$/);
    if (bullet) {
      const body = bullet[2];
      const split = body.split(/[:：]/);
      points.push(split.length > 1 ? { title: split[0], detail: split.slice(1).join('：') } : { title: body });
    } else if (heading) {
      points.push({ title: heading[1] });
    } else {
      rest.push(line);
    }
  }
  return { conclusion, points, rest: rest.join('\n') };
}

export function StructuredResult({
  text,
  title = '生成结果',
  tags = [],
  actions,
  aiGenerated = false,
}: {
  text: string;
  title?: string;
  tags?: string[];
  actions?: React.ReactNode;
  aiGenerated?: boolean;
}) {
  const parsed = useMemo(() => parsePoints(text), [text]);
  const [openAll, setOpenAll] = useState(false);
  const visible = openAll ? parsed.points : parsed.points.slice(0, 5);
  const formula = hasFormula(text);

  return (
    <section className="space-y-3" data-testid="structured-result">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/80 p-4">
        <div className="flex items-start gap-3">
          <IconTile><Sparkles className="h-5 w-5" aria-hidden /></IconTile>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="cn-h2 m-0">{title}</h3>
              {aiGenerated ? <StatusPill tone="brand">AI 生成</StatusPill> : null}
            </div>
            <p className="cn-body mt-2 max-w-[680px]">{parsed.conclusion || '结果已生成，请核对后再使用。'}</p>
          </div>
        </div>
      </div>

      {visible.length > 0 ? (
        <ul className="space-y-2">
          {visible.map((point) => (
            <li key={point.title} className="cn-inset flex items-start gap-3 p-3">
              <IconTile className="!h-9 !w-9"><ListChecks className="h-4 w-4" aria-hidden /></IconTile>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-900">{point.title}</p>
                {point.detail ? <p className="cn-caption mt-1 line-clamp-2">{point.detail}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {parsed.points.length > 5 ? (
        <button type="button" className="text-sm font-medium text-indigo-700" onClick={() => setOpenAll((value) => !value)}>
          {openAll ? '收起要点' : `展开其余 ${parsed.points.length - 5} 条`}
        </button>
      ) : null}

      {tags.length ? (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => <StatusPill key={tag}>{tag}</StatusPill>)}
        </div>
      ) : null}

      <details className="cn-inset px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-zinc-700">
          <Lightbulb className="h-4 w-4 text-indigo-600" aria-hidden />
          查看完整内容
          <ChevronDown className="ml-auto h-4 w-4" aria-hidden />
        </summary>
        <div className="cn-measure mt-3">
          {formula ? <FormulaText text={text} /> : <p className="whitespace-pre-wrap text-[15px] leading-[1.73] text-zinc-800">{text}</p>}
        </div>
      </details>

      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : (
        <p className="cn-caption flex items-center gap-1"><CheckCircle2 className="h-4 w-4" aria-hidden />发布前请人工确认</p>
      )}
    </section>
  );
}
