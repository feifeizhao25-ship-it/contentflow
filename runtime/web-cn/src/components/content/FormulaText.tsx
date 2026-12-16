'use client';

import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * 正文里的公式渲染（第3轮实测：勾股定理写成「a方加b方等于c方」，没有公式显示）。
 * 只识别 $...$（行内）与 $$...$$（独立一行）；KaTeX 设 throwOnError:false + trust:false，渲染失败时原样显示文字，不执行任何脚本。
 */
export type FormulaPart = { kind: 'text'; value: string } | { kind: 'math'; value: string; display: boolean };

export function splitFormula(text: string): FormulaPart[] {
  const parts: FormulaPart[] = [];
  const re = /\$\$([^$]{1,400})\$\$|\$([^$\n]{1,200})\$/g;
  let last = 0;
  for (const m of String(text || '').matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ kind: 'text', value: text.slice(last, i) });
    parts.push(m[1] !== undefined ? { kind: 'math', value: m[1].trim(), display: true } : { kind: 'math', value: m[2].trim(), display: false });
    last = i + m[0].length;
  }
  if (last < String(text || '').length) parts.push({ kind: 'text', value: text.slice(last) });
  return parts;
}

export function hasFormula(text: string): boolean {
  return splitFormula(text).some((p) => p.kind === 'math');
}

function markdownText(value: string): React.ReactNode[] {
  const chunks = value.split(/(\*\*[^*]+\*\*)/g);
  return chunks.map((chunk, index) => {
    if (chunk.startsWith('**') && chunk.endsWith('**') && chunk.length > 4) {
      return <strong key={index}>{chunk.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={index}>{chunk}</React.Fragment>;
  });
}

export function FormulaText({ text, className }: { text: string; className?: string }) {
  const parts = useMemo(() => splitFormula(text), [text]);
  return (
    <div className={className} data-testid="formula-text" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>
      {parts.map((p, i) => {
        if (p.kind === 'text') return <React.Fragment key={i}>{markdownText(p.value)}</React.Fragment>;
        const html = katex.renderToString(p.value, { throwOnError: false, displayMode: p.display, trust: false, strict: 'ignore', output: 'htmlAndMathml' });
        return <span key={i} className={p.display ? 'block my-2 text-center' : 'inline'} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}
