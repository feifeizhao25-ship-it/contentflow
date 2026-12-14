import { draftFromImport } from './content-import';
import { scoreTitles } from '../ai/title-scores';
import { suggestPublishHour } from '../analytics/publish-time';
import { sendOutbound } from '../team/outbound-notify';
import { planCoverCarousel } from '../ai/cover-carousel';

describe('P1 下半规则', () => {
  it('markdown 导入保留标题和图片地址，不抓取页面', () => {
    const draft = draftFromImport('稿.md', { text: '# 导入标题\n正文\n![图](https://example.com/a.png)' });
    expect(draft).toMatchObject({ title: '导入标题' });
    if ('body' in draft) expect(draft.body).toContain('https://example.com/a.png');
  });

  it('标题评分不承诺流量，并标出绝对化用语', () => {
    const scored = scoreTitles(['这是最佳标题', '今天怎么开始？', '三步清单', '普通标题', '还有一个']);
    expect(scored.scores).toHaveLength(5);
    expect(scored.disclaimer).toContain('不承诺流量');
    expect(scored.scores[0].absolute).toBe(true);
    expect(scored.scores[1].question).toBe(true);
  });

  it('不足 20 条不给发布时间建议', () => {
    expect(suggestPublishHour([{ hour: 9, views: 10, saves: 1 }])).toEqual({ available: false, message: '样本不足' });
  });

  it('满 20 条但没有阅读量时也不给建议', () => {
    const samples = Array.from({ length: 20 }, () => ({ hour: 9, views: 0, saves: 0 }));
    expect(suggestPublishHour(samples)).toEqual({ available: false, message: '样本不足' });
  });

  it('未配置出图时轮播不占额度', () => {
    expect(planCoverCarousel(4, false)).toEqual({ available: false, notice: '待配置', chargedImages: 0 });
    expect(planCoverCarousel(4, true)).toEqual({ available: true, count: 4, chargedImages: 4 });
  });

  it('未配置邮件和短信时不发送', async () => {
    const sender = { send: jest.fn() };
    const out = await sendOutbound({ channel: 'email', kind: 'weekly', to: 'a@example.com' }, false, {}, sender);
    expect(out).toEqual({ sent: false, notice: '待配置' });
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('退订后即使配置了也不发送', async () => {
    const sender = { send: jest.fn() };
    const out = await sendOutbound({ channel: 'email', kind: 'approval', to: 'a@example.com' }, true, { SMTP_HOST: 'smtp.example.com' }, sender);
    expect(out).toEqual({ sent: false, notice: '已退订' });
    expect(sender.send).not.toHaveBeenCalled();
  });
});
