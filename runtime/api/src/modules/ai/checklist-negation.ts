/**
 * 内容包结尾的「发布前核对清单」由模型写。实测（2026-12-12，10 个测试用户中 2 个）模型仍会写出
 * 「- [ ] 不把花束写成有治疗、治愈疾病作用」这类否定句，原词被合规检查命中，整包被拦。
 * 这里只处理**核对清单（- [ ]）里、高风险原词前面有否定词（不/无/未/没有/避免/禁止）**的行，改写成不含原词的中性核对项；
 * 正文其他位置一律不动，合规检查照常执行。
 */
const NEGATION = /^(\s*[-*]\s*\[\s?[xX]?\]\s*)/;
const NEG_WORD = /(不|无|未|没有|避免|禁止|勿|别)/;
const RISKY = /(治疗|治愈|疗效|根治|药效|处方|最[高低好佳强大]|第一|顶级|100%|百分之百|保证|包治|特效|无副作用|零风险|稳赚|保本)/;
const NEUTRAL = '核对：没有夸大功效、绝对化用语、效果承诺或与疾病治疗相关的表述（以合规检查结果为准）';

export function neutralizeNegatedChecklist(text: string): { text: string; rewritten: number } {
  let rewritten = 0;
  const out = text.split('\n').map((line) => {
    const m = line.match(NEGATION);
    const rest = m ? line.slice(m[0].length) : '';
    const hit = rest.match(RISKY);
    if (!m || !hit || hit.index === undefined || !NEG_WORD.test(rest.slice(0, hit.index))) return line;
    rewritten += 1;
    return `${m[1]}${NEUTRAL}`;
  });
  // 多行改写后会出现重复的中性项，只保留第一条
  const seen = new Set<string>();
  const dedup = out.filter((line) => {
    if (!line.endsWith(NEUTRAL)) return true;
    if (seen.has(NEUTRAL)) return false;
    seen.add(NEUTRAL);
    return true;
  });
  return { text: dedup.join('\n'), rewritten };
}
