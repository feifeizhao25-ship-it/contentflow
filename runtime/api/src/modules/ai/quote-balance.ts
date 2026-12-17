/**
 * 标题和开场钩子的引号必须成对。
 * 实测 DeepSeek 会给出「国家级认证”保健品别急着信」：开头的 “ 被剥掉或没写，只剩一个后引号。
 * 只有一个后引号、前面没有前引号时，把前引号补回开头；其余落单的引号删掉。
 * 成对的引号保持原样。
 */
const PAIRS: Array<{ open: string; close: string }> = [
  { open: '“', close: '”' },
  { open: '「', close: '」' },
  { open: '『', close: '』' },
  { open: '"', close: '"' },
];

export function balanceQuotes(text: string): string {
  let out = String(text ?? '');
  for (const pair of PAIRS) {
    out = pair.open === pair.close ? balanceSymmetric(out, pair.open) : balanceAsymmetric(out, pair.open, pair.close);
  }
  return out;
}

function balanceAsymmetric(text: string, open: string, close: string): string {
  const chars = [...text];
  const unmatchedOpen: number[] = [];
  const unmatchedClose: number[] = [];
  for (let i = 0; i < chars.length; i += 1) {
    if (chars[i] === open) unmatchedOpen.push(i);
    else if (chars[i] === close) {
      if (unmatchedOpen.length) unmatchedOpen.pop();
      else unmatchedClose.push(i);
    }
  }
  if (!unmatchedOpen.length && !unmatchedClose.length) return text;
  // 全文没有前引号、只多出一个后引号：前引号是被剥掉的，补回开头。
  if (!unmatchedOpen.length && unmatchedClose.length === 1 && !chars.includes(open)) return open + text;
  const drop = new Set<number>([...unmatchedOpen, ...unmatchedClose]);
  return chars.filter((_, index) => !drop.has(index)).join('');
}

function balanceSymmetric(text: string, mark: string): string {
  const chars = [...text];
  const indexes: number[] = [];
  for (let i = 0; i < chars.length; i += 1) if (chars[i] === mark) indexes.push(i);
  if (indexes.length % 2 === 0) return text;
  if (indexes.length === 1) {
    if (indexes[0] > 0) return mark + text;
    return chars.slice(1).join('');
  }
  const unmatchedOpen: number[] = [];
  for (const index of indexes) {
    if (unmatchedOpen.length % 2 === 0) unmatchedOpen.push(index);
    else unmatchedOpen.pop();
  }
  const drop = new Set(unmatchedOpen);
  return chars.filter((_, index) => !drop.has(index)).join('');
}
