/** 去掉给普通用户看的正文里的 Markdown 加粗符号，公式里的 $ 原样保留。 */
export function stripMarkdownStars(text: string): string {
  const saved: string[] = [];
  const parked = String(text ?? '').replace(/\$\$[^$]{1,400}\$\$|\$[^$\n]{1,200}\$/g, (match) => {
    saved.push(match);
    return `\u0000${saved.length - 1}\u0000`;
  });
  const cleaned = parked.replace(/\*\*([^*]+)\*\*/g, '$1').replaceAll('**', '');
  return cleaned.replace(/\u0000(\d+)\u0000/g, (_match, index) => saved[Number(index)] ?? '');
}
