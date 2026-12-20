import { decodeBrandFile } from '../persona/brand-library';
import { markdownToPlainText } from '../../common/plain-markdown';

export function draftFromImport(filename: string, payload: { text?: string; base64?: string }): { title: string; body: string } | { error: string } {
  const decoded = decodeBrandFile(filename, payload);
  if ('error' in decoded) return decoded;
  const lines = decoded.text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const heading = lines.find((line) => line.startsWith('#'))?.replace(/^#+\s*/, '') || lines[0] || '未命名导入';
  const markdownImages = [...decoded.text.matchAll(/!\[[^\]]*]\(([^)]+)\)/g)].map((match) => match[1]);
  const htmlImages = [...decoded.text.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((match) => match[1]);
  const images = [...markdownImages, ...htmlImages].slice(0, 9);
  const imageNote = images.length ? `\n\n图片：\n${images.join('\n')}` : '';
  const body = markdownToPlainText(`${decoded.text}${imageNote}`).slice(0, 20000);
  return { title: heading.replace(/^#+\s*/, '').slice(0, 80), body };
}
