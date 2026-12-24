import { draftFromImport } from './content-import';
import { scoreTitles } from '../ai/title-scores';
import { suggestPublishHour } from '../analytics/publish-time';
import { sendOutbound } from '../team/outbound-notify';
import { planCoverCarousel } from '../ai/cover-carousel';
import { IMAGE_QUOTA_MESSAGE } from '../billing/cn-media-quota';
import { SAME_MINUTE_CONFLICT } from '../publish/reschedule';

describe('P1 下半规则', () => {
  it('markdown 导入保留标题和图片地址，不抓取页面', () => {
    const draft = draftFromImport('稿.md', { text: '# 导入标题\n正文\n![图](https://example.com/a.png)' });
    expect(draft).toMatchObject({ title: '导入标题' });
    if ('body' in draft) {
      expect(draft.body).toContain('https://example.com/a.png');
      expect(draft.body).not.toMatch(/^#\s/m);
      expect(draft.body).toContain('导入标题');
    }
  });

  it('markdown 导入同时保留本地图片和网络图片', () => {
    const draft = draftFromImport('稿.md', { text: '# 标题\n![本地](images/a.png)\n![网络](https://example.com/b.png)\n<img src="./c.png" alt="图">' });
    expect(draft).toMatchObject({ title: '标题' });
    if ('body' in draft) {
      expect(draft.body).toContain('images/a.png');
      expect(draft.body).toContain('https://example.com/b.png');
      expect(draft.body).toContain('./c.png');
    }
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
    expect(planCoverCarousel(4, false, false)).toEqual({ available: true, count: 4, chargedImages: 0, localFallback: true, notice: '未配置生图模型密钥，已用本地排版生成金句轮播图，不占图片额度。每张都带「AI 生成」标注。' });
    expect(planCoverCarousel(4, true, false)).toEqual({ available: false, notice: IMAGE_QUOTA_MESSAGE, chargedImages: 0 });
    expect(planCoverCarousel(4, true, true)).toEqual({ available: true, count: 4, chargedImages: 4, localFallback: false, notice: '出图已配置，每张会计入图片额度。金句轮播图均带「AI 生成」标注。' });
    expect(SAME_MINUTE_CONFLICT).toBe('同一账号在这一分钟已有任务');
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
