/** 与 API `publish/pre-publish-checklist.ts` 同一套标签。只展示，不自动放行。 */
export const PRE_PUBLISH_CHECKLIST = [
  {
    id: 'ai-generated-label',
    label: '人工智能生成内容标识',
    detail: '内容含人工智能生成合成成分时，保留显式标识，不删除、不隐藏。这不是法律意见。',
  },
  {
    id: 'compliance-risk-words',
    label: '合规风险词与极限词',
    detail: '发布前核对称呼、功效、绝对化用语和平台禁止的引流说法。命中后按体检报告逐条改写。',
  },
  {
    id: 'platform-basic-rules',
    label: '平台基础规则',
    detail: '核对标题字数、正文长度和该平台常见格式。规则以产品内说明为准，不是平台官方文本。',
  },
  {
    id: 'manual-confirm-publish',
    label: '人工确认发布',
    detail: '所有平台都要人工确认后由你亲自发布。系统不会在未授权时自动代发。',
  },
] as const;
