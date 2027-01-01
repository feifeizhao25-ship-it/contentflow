'use client';

import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { hasFormula, markdownChunks, splitFormula } from '@/lib/formula-preview';

/**
 * 正文里的公式渲染（第3轮实测：勾股定理写成「a方加b方等于c方」，没有公式显示）。
 * 只识别 $...$（行内）与 $$...$$（独立一行）；KaTeX 设 throwOnError:false + trust:false，渲染失败时原样显示文字，不执行任何脚本。
 */
export type { FormulaPart } from '@/lib/formula-preview';
export { hasFormula, splitFormula };

export function FormulaText({ text, className }: { text: string; className?: string }) {
  const parts = useMemo(() => splitFormula(text), [text]);
  return (
    <div className={className} data-testid="formula-text" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.73, maxWidth: 680 }}>
      {parts.map((p, i) => {
        if (p.kind === 'text') {
          return (
            <React.Fragment key={i}>
              {markdownChunks(p.value).map((chunk, index) => chunk.bold ? <strong key={index}>{chunk.text}</strong> : <React.Fragment key={index}>{chunk.text}</React.Fragment>)}
            </React.Fragment>
          );
        }
        const html = katex.renderToString(p.value, { throwOnError: false, displayMode: p.display, trust: false, strict: 'ignore', output: 'htmlAndMathml' });
        return <span key={i} className={p.display ? 'block my-2 text-center' : 'inline'} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}
