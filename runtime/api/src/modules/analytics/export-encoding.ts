/** 识别用户上传表格的编码。国内 Excel 导出的 CSV 经常是 GBK / GB18030。 */

export type DetectedEncoding = 'utf-8' | 'utf-8-bom' | 'gb18030';

function looksLikeUtf8(buf: Buffer): boolean {
  try {
    const text = buf.toString('utf8');
    return !text.includes('\uFFFD') && Buffer.from(text, 'utf8').equals(buf);
  } catch {
    return false;
  }
}

export function decodeExportText(buf: Buffer): { text: string; encoding: DetectedEncoding } {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { text: buf.subarray(3).toString('utf8'), encoding: 'utf-8-bom' };
  }
  if (looksLikeUtf8(buf)) {
    return { text: buf.toString('utf8'), encoding: 'utf-8' };
  }
  const gbk = new TextDecoder('gb18030').decode(buf);
  return { text: gbk, encoding: 'gb18030' };
}

export function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}
