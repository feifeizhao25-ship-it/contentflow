import { diagnoseViralContent } from './viral-diagnose';
import { replicaDraftsForPlatforms } from './viral-replica';

describe('多端防搬运复刻', () => {
  const title = '为什么新手总在第一步做错';
  const body = '为什么很多人第一步就做错了？先核对清单，再按顺序操作，最后检查结果。记得收藏。';
  const report = diagnoseViralContent({ title, body });

  it('按平台生成差异化草稿，正文不等于原文', () => {
    const drafts = replicaDraftsForPlatforms(['xhs', 'douyin', 'zhihu'], title, body, report);
    expect(drafts).toHaveLength(3);
    expect(drafts.map((item) => item.platform)).toEqual(['xhs', 'douyin', 'zhihu']);
    for (const draft of drafts) {
      expect(draft.body).not.toBe(body);
      expect(draft.body.replace(/\s+/g, '')).not.toBe(body.replace(/\s+/g, ''));
      expect(draft.title).not.toBe(title);
      expect(draft.body).toContain('【本内容由 AI 生成】');
      expect(draft.tags).toContain('防搬运复刻');
    }
    expect(drafts[0].body).toContain('可以照着做的清单');
    expect(drafts[1].body).toContain('黄金前3秒');
    expect(drafts[2].body).toContain('先给结论');
  });

  it('复刻时改写绝对化承诺和站外引流', () => {
    const risky = diagnoseViralContent({ title: '最佳方法', body: '加微信领取国家级配方，保证根治。' });
    const [draft] = replicaDraftsForPlatforms(['kuaishou'], '最佳方法', '加微信领取国家级配方，保证根治。', risky);
    expect(draft.body).not.toMatch(/加微信|国家级|根治/);
  });
});
