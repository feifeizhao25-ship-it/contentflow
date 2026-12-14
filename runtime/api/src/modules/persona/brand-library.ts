/**
 * 品牌资料：只保存用户上传的正文，按租户切片后用 BM25 检索。
 * 不抓取链接，也不调用向量模型。没有 DASHSCOPE_API_KEY 时就是这条路径。
 */
import { inflateRawSync } from 'node:zlib';
import { BM25Index } from '../library/bm25';

export const BRAND_DOC_MAX_BYTES = 512 * 1024;
export const BRAND_CHUNK_CHARS = 400;

export interface BrandChunkInput {
  id: string;
  tenantId: string;
  heading: string;
  content: string;
}

export interface BrandCitation {
  chunkId: string;
  heading: string;
  excerpt: string;
}

export function chunkBrandText(filename: string, text: string): Array<{ heading: string; content: string; position: number }> {
  const clean = text.split('\0').join('').trim();
  if (!clean) return [];
  const chunks: Array<{ heading: string; content: string; position: number }> = [];
  let position = 0;
  for (let i = 0; i < clean.length; i += BRAND_CHUNK_CHARS) {
    const content = clean.slice(i, i + BRAND_CHUNK_CHARS).trim();
    if (!content) continue;
    chunks.push({ heading: filename.slice(0, 80), content, position });
    position += 1;
  }
  return chunks;
}

export function searchBrandChunks(query: string, chunks: readonly BrandChunkInput[], tenantId: string, topK = 3): BrandCitation[] {
  const own = chunks.filter((chunk) => chunk.tenantId === tenantId && chunk.content.trim());
  if (!own.length || !query.trim()) return [];
  const index = new BM25Index(own.map((chunk) => ({ heading: chunk.heading, content: chunk.content })));
  return index.query(query, topK).map((hit) => {
    const chunk = own[hit.index];
    return { chunkId: chunk.id, heading: chunk.heading, excerpt: chunk.content.slice(0, 120) };
  });
}

export function brandPromptBlock(citations: readonly BrandCitation[]): string {
  if (!citations.length) return '';
  const lines = citations.map((item, index) => `[品牌资料${index + 1}] ${item.heading}：${item.excerpt}`);
  return `\n\n品牌资料（只可引用下面这些片段，不要编造资料里没有的事实）：\n${lines.join('\n')}`;
}

export function assertBrandUpload(filename: string, byteLength: number): string | null {
  const name = filename.trim().slice(0, 120);
  if (!name) return '请选择文件';
  if (!/\.(txt|md|docx)$/i.test(name)) return '只接受 txt、md、docx';
  if (byteLength <= 0) return '文件是空的';
  if (byteLength > BRAND_DOC_MAX_BYTES) return `单个文件不能超过 ${Math.floor(BRAND_DOC_MAX_BYTES / 1024)} KB`;
  return null;
}

function zipEntries(buffer: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 30 <= buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buffer.readUInt16LE(offset + 8);
    const compressed = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString('utf8');
    const data = buffer.subarray(dataStart, dataStart + compressed);
    if (method === 0) out.set(name, Buffer.from(data));
    else if (method === 8) out.set(name, inflateRawSync(data));
    offset = dataStart + compressed;
  }
  return out;
}

export function extractDocxText(buffer: Buffer): string {
  const xml = zipEntries(buffer).get('word/document.xml');
  if (!xml) return '';
  return xml.toString('utf8')
    .replace(/<w:p[^>]*>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function decodeBrandFile(filename: string, payload: { text?: string; base64?: string }): { text: string } | { error: string } {
  const bytes = typeof payload.base64 === 'string'
    ? Buffer.from(payload.base64, 'base64')
    : Buffer.from(typeof payload.text === 'string' ? payload.text : '', 'utf8');
  const problem = assertBrandUpload(filename, bytes.length);
  if (problem) return { error: problem };
  if (/\.docx$/i.test(filename)) {
    const text = extractDocxText(bytes);
    if (!text) return { error: '没有从文档里读出文字' };
    return { text };
  }
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!text) return { error: '文件是空的' };
  return { text };
}
