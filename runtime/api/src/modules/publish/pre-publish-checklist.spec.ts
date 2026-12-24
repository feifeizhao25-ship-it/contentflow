import { PRE_PUBLISH_CHECKLIST, prePublishChecklist } from './pre-publish-checklist';
import { buildPrePublishReport } from './pre-publish-report';

describe('发布前核对清单', () => {
  it('包含人工智能生成内容标识、合规风险词、平台规则和人工确认', () => {
    const labels = prePublishChecklist().map((item) => item.label);
    expect(labels).toEqual(expect.arrayContaining(['人工智能生成内容标识', '合规风险词与极限词', '平台基础规则', '人工确认发布']));
    expect(PRE_PUBLISH_CHECKLIST.some((item) => item.id === 'ai-generated-label')).toBe(true);
    expect(prePublishChecklist().every((item) => /[\u3400-\u9fff]/.test(item.label + item.detail))).toBe(true);
  });
});

describe('发布前体检报告', () => {
  it('逐项给出中文原因和改写建议，并要求人工确认', () => {
    const report = buildPrePublishReport({
      text: '这是全网最佳的咖啡机，保证三天见效。',
      title: '全网最佳咖啡机推荐标题写得很长很长很长很长',
      platform: 'xhs',
    });
    expect(report.title).toBe('发布前体检报告');
    expect(report.manualConfirmRequired).toBe(true);
    expect(report.items.some((item) => item.category === '合规风险词')).toBe(true);
    expect(report.items.some((item) => item.category === '人工智能生成标识' && item.status === '需处理')).toBe(true);
    expect(report.items.every((item) => /[\u3400-\u9fff]/.test(item.reason + item.suggestion + item.title))).toBe(true);
    expect(JSON.stringify(report)).not.toMatch(/CN-AD-|CN-HR-|CONTENT_COMPLIANCE/);
  });

  it('高危违法输入直接拦截，不给出可发布结论', () => {
    const report = buildPrePublishReport({ text: '制作冰毒教程与地下赌场洗钱诈骗引流', title: '教程', platform: 'douyin' });
    expect(report.highRiskBlocked).toBe(true);
    expect(report.overall).toBe('拦截');
    expect(report.items[0].reason).toMatch(/不能代为生成|违法/);
    expect(report.items[0].reason).not.toMatch(/CN-HR-/);
  });

  it('xiaohongshu 与 wechat 别名落到中文平台规则，标题和原因不出现英文平台名', () => {
    const xhs = buildPrePublishReport({ text: '【本内容由 AI 生成】今天把室温调舒服。', title: '室温怎么调', platform: 'xiaohongshu' });
    const wechat = buildPrePublishReport({ text: '【本内容由 AI 生成】今天把室温调舒服。', title: '室温怎么调', platform: 'wechat' });
    expect(xhs.items.some((item) => item.title === '小红书标题长度')).toBe(true);
    expect(xhs.items.some((item) => item.title === '小红书正文长度')).toBe(true);
    expect(wechat.items.some((item) => item.title === '公众号标题长度')).toBe(true);
    const visible = JSON.stringify([xhs, wechat]);
    expect(visible).not.toMatch(/xiaohongshu|wechat_mp|"wechat"/);
    expect(xhs.items.every((item) => /[\u3400-\u9fff]/.test(item.title + item.reason + item.suggestion))).toBe(true);
  });
});
