/**
 * 国内版正文给抖音、小红书、公众号等纯文本平台分发。
 * 模型若仍吐出简单行内 LaTeX，这里只把常见符号换成可读 Unicode，不尝试完整公式排版。
 */

export const DOMESTIC_PLAIN_MATH_PROMPT =
  '严禁输出原生 LaTeX 数学语法（如 $...$、$$...$$、\\ge、\\le、\\frac、\\times 等）。涉及数学表达式必须使用纯文本可读符号（如 ≥、≤、×、÷、≠、a ≥ f(x)）或中文表述，不要使用 $ 包裹公式。';

const COMMANDS: Array<[RegExp, string]> = [
  [/\\geq\b/g, '≥'],
  [/\\ge\b/g, '≥'],
  [/\\leq\b/g, '≤'],
  [/\\le\b/g, '≤'],
  [/\\neq\b/g, '≠'],
  [/\\ne\b/g, '≠'],
  [/\\times\b/g, '×'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\cdot\b/g, '·'],
  [/\\approx\b/g, '≈'],
  [/\\infty\b/g, '∞'],
];

function convertInner(inner: string): string {
  let next = String(inner ?? '');
  next = next.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
  next = next.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
  for (const [pattern, replacement] of COMMANDS) next = next.replace(pattern, replacement);
  next = next.replace(/[{}]/g, '');
  return next.replace(/[ \t]{2,}/g, ' ').trim();
}

function looksLikeMath(inner: string): boolean {
  return /\\[a-zA-Z]+|[_^=<>]|[a-zA-Z]/.test(inner);
}

export function sanitizeDomesticPlainMath(text: string): string {
  let next = String(text ?? '');
  if (!next) return next;
  next = next.replace(/\$\$([^$]{1,400})\$\$/g, (full, inner: string) => (looksLikeMath(inner) ? convertInner(inner) : full));
  next = next.replace(/\$([^$\n]{1,200})\$/g, (full, inner: string) => (looksLikeMath(inner) ? convertInner(inner) : full));
  if (/\\(?:geq|ge|leq|le|neq|ne|times|div|pm|cdot|approx|infty|frac|sqrt)\b/.test(next)) {
    next = convertInner(next);
  }
  return next;
}
