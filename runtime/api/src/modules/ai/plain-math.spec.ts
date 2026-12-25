import { DOMESTIC_PLAIN_MATH_PROMPT, sanitizeDomesticPlainMath } from './plain-math';

describe('国内版纯文本公式清理', () => {
  it('把常见行内 LaTeX 转成可读符号', () => {
    expect(sanitizeDomesticPlainMath('当 $a \\ge f(x)$ 时成立')).toBe('当 a ≥ f(x) 时成立');
    expect(sanitizeDomesticPlainMath('$$x \\le 3$$')).toBe('x ≤ 3');
    expect(sanitizeDomesticPlainMath('面积是 \\frac{1}{2} \\times 底')).toContain('×');
    expect(sanitizeDomesticPlainMath('面积是 \\frac{1}{2} \\times 底')).not.toContain('\\frac');
    expect(sanitizeDomesticPlainMath('a \\neq b')).toBe('a ≠ b');
  });

  it('提示词明确禁止原生 LaTeX', () => {
    expect(DOMESTIC_PLAIN_MATH_PROMPT).toContain('严禁输出原生 LaTeX');
    expect(DOMESTIC_PLAIN_MATH_PROMPT).toContain('≥');
  });
});
