import { collapseDuplicateAiLabels, markdownToPlainText } from './plain-markdown';
import { AI_TEXT_LABEL } from './ai-content-label';

describe('导入 Markdown 收成纯文本', () => {
  it('去掉标题井号和加粗记号，保留正文', () => {
    expect(markdownToPlainText('# 冬季久坐肩颈僵？\n\n**肩颈**放松')).toBe('冬季久坐肩颈僵？\n\n肩颈放松');
  });

  it('重复的 AI 标识只留一次', () => {
    const doubled = `${AI_TEXT_LABEL}\n${AI_TEXT_LABEL}\n正文`;
    expect(collapseDuplicateAiLabels(doubled)).toBe(`${AI_TEXT_LABEL}\n正文`);
    expect(markdownToPlainText(doubled).startsWith(AI_TEXT_LABEL)).toBe(true);
    expect(markdownToPlainText(doubled).split(AI_TEXT_LABEL).length - 1).toBe(1);
  });

  it('标识之间夹标题时也只留文首一次', () => {
    const historical = `${AI_TEXT_LABEL}\n冬季久坐肩颈僵？办公室5分钟放松法\n\n${AI_TEXT_LABEL}\n正文`;
    expect(collapseDuplicateAiLabels(historical).split(AI_TEXT_LABEL).length - 1).toBe(1);
    expect(collapseDuplicateAiLabels(historical).startsWith(AI_TEXT_LABEL)).toBe(true);
    expect(markdownToPlainText(historical)).toContain('冬季久坐肩颈僵？办公室5分钟放松法');
  });
});
