import { normalizeMetricsReturn, rejectSecretFields } from './metrics-return';

describe('浏览器助手指标回传', () => {
  it('收成结构化数字，并要求任务编号', () => {
    const row = normalizeMetricsReturn({
      taskId: 'task-1',
      platform: 'douyin',
      pageUrl: 'https://creator.douyin.com/creator-micro/data/stats',
      views: 12000,
      likes: 320,
      comments: 18,
      saves: 44,
      followers: 9,
    });
    expect(row.taskId).toBe('task-1');
    expect(row.views).toBe(12000);
    expect(row.likes).toBe(320);
  });

  it('拒绝登录态字段和空指标', () => {
    expect(() => rejectSecretFields({ cookie: 'a=1' })).toThrow(/登录信息/);
    expect(() => normalizeMetricsReturn({ taskId: 'task-1', views: 0, likes: 0 })).toThrow(/真实指标/);
    expect(() => normalizeMetricsReturn({ views: 10 })).toThrow(/任务编号/);
  });
});
