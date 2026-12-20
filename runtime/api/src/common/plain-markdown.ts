import { collapseDuplicateAiLabels } from './ai-content-label';

export { collapseDuplicateAiLabels };

/** 把导入稿里的 Markdown 标题、加粗等记号收成可直接发布的纯文本。 */
export function markdownToPlainText(text: string): string {
  let out = String(text ?? '').replace(/\r\n/g, '\n');
  out = out.replace(/^#{1,6}\s+/gm, '');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
  out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, url) => (alt ? `${alt} ${url}` : url));
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  return collapseDuplicateAiLabels(out).replace(/\n{3,}/g, '\n\n').trim();
}
