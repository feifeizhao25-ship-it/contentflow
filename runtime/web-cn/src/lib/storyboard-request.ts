/** 网页分镜请求必须带上当前文章标题和全文，避免模型只凭主题编造正文里没有的内容。 */
export function storyboardPayload(input: {
  topic?: string;
  title?: string;
  body?: string;
  content?: string;
  sourceText?: string;
  platform?: string;
  contentId?: string;
}): { topic: string; title: string; body: string; content: string; sourceText: string; platform?: string; contentId?: string } {
  const title = String(input.title || input.topic || '').trim();
  const body = String(input.body || input.content || input.sourceText || '').trim();
  return {
    topic: title,
    title,
    body,
    content: body,
    sourceText: body,
    ...(input.platform ? { platform: input.platform } : {}),
    ...(input.contentId ? { contentId: input.contentId } : {}),
  };
}
