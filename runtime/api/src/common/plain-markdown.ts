import { AI_TEXT_LABEL, AI_TEXT_LABEL_EN } from './ai-content-label';

/** 把导入稿里的 Markdown 标题、加粗等记号收成可直接发布的纯文本。 */
export function markdownToPlainText(text: string): string {
  let out = String(text ?? '').replace(/\r\n/g, '\n');
  out = out.replace(/^#{1,6}\s+/gm, '');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
  out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, url) => (alt ? `${alt} ${url}` : url));
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  return collapseDuplicateAiLabels(out).replace(/\n{3,}/g, '\n\n').trim();
}

/** 同一段正文里重复出现的法定标识只保留第一次。 */
export function collapseDuplicateAiLabels(text: string): string {
  let out = String(text ?? '');
  for (const label of [AI_TEXT_LABEL, AI_TEXT_LABEL_EN]) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?:${escaped}\\s*){2,}`, 'g'), `${label}\n`);
  }
  return out;
}
