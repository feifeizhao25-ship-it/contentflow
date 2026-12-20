import { collapseDuplicateAiLabels } from './ai-content-label';

/** 预览和复制时去掉 Markdown 标题井号，避免「# 标题」原样出现。 */
export function readableMarkdown(text: string): string {
  let out = String(text ?? '').replace(/\r\n/g, '\n');
  out = out.replace(/^#{1,6}\s+/gm, '');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1');
  return collapseDuplicateAiLabels(out);
}
