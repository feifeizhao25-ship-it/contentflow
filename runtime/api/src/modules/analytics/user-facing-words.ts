/** 给用户看的句子里，不在名单上的英文词。品牌名和规则编号可以留下。 */
const ALLOWED = new Set(['AI', 'PDF', 'DeepSeek', 'MiniMax', 'Word']);

export function unexpectedAsciiWords(text: string): string[] {
  const found = text.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) ?? [];
  return [...new Set(found.filter((word) => !ALLOWED.has(word) && !/^CN-[A-Z0-9-]+$/.test(word) && !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(word)))];
}
