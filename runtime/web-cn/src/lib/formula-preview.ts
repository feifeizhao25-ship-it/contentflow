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

/** 编辑框里不留下 Markdown 加粗符号。公式里的 $ 原样保留。 */
export function stripMarkdownStars(text: string): string {
  const saved: string[] = [];
  const parked = String(text ?? '').replace(/\$\$[^$]{1,400}\$\$|\$[^$\n]{1,200}\$/g, (match) => {
    saved.push(match);
    return `\uE000${saved.length - 1}\uE001`;
  });
  const cleaned = parked.replace(/\*\*([^*]+)\*\*/g, '$1').replaceAll('**', '');
  return cleaned.replace(/\uE000(\d+)\uE001/g, (_match, index) => saved[Number(index)] ?? '');
}

/** 成对的 **文字** 变成加粗；公式抽走后剩下的单独 ** 不再显示。 */
export function markdownChunks(value: string): Array<{ bold: boolean; text: string }> {
  const chunks: Array<{ bold: boolean; text: string }> = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const match of value.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) chunks.push({ bold: false, text: value.slice(last, index).replaceAll('**', '') });
    chunks.push({ bold: true, text: match[1] });
    last = index + match[0].length;
  }
  if (last < value.length) chunks.push({ bold: false, text: value.slice(last).replaceAll('**', '') });
  return chunks.filter((chunk) => chunk.text.length > 0);
}
