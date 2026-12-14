export function countVariantSignals(body: string) {
  const hashtags = body.match(/#[^\s#]{1,30}/g) ?? [];
  return { charCount: [...body].length, hashtagCount: hashtags.length, labelKept: /AI\s*生成|人工智能生成|本内容由 AI 生成/.test(body) };
}

export function highlightTerms(text: string, terms: string[]): Array<{ text: string; hit: boolean }> {
  const needles = [...new Set(terms.map((term) => term.trim()).filter((term) => term.length > 0))].sort((a, b) => b.length - a.length);
  if (!needles.length || !text) return [{ text, hit: false }];
  const out: Array<{ text: string; hit: boolean }> = [];
  let index = 0;
  while (index < text.length) {
    const found = needles.find((term) => text.startsWith(term, index));
    if (!found) {
      const next = out.at(-1);
      if (next && !next.hit) next.text += text[index];
      else out.push({ text: text[index], hit: false });
      index += 1;
    } else {
      out.push({ text: found, hit: true });
      index += found.length;
    }
  }
  return out;
}

export function textDiff(before: string, after: string): Array<{ kind: 'same' | 'add' | 'del'; text: string }> {
  if (before === after) return before ? [{ kind: 'same', text: before }] : [];
  let start = 0;
  const endLimit = Math.min(before.length, after.length);
  while (start < endLimit && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const out: Array<{ kind: 'same' | 'add' | 'del'; text: string }> = [];
  if (start) out.push({ kind: 'same', text: before.slice(0, start) });
  if (endBefore > start) out.push({ kind: 'del', text: before.slice(start, endBefore) });
  if (endAfter > start) out.push({ kind: 'add', text: after.slice(start, endAfter) });
  if (endBefore < before.length) out.push({ kind: 'same', text: before.slice(endBefore) });
  return out;
}
