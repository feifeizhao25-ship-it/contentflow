import { ViralLabController } from './viral-lab.controller';
import { MemoryViralLabStore } from './viral-lab-store';
import { ViralLabService } from './viral-lab.service';

function setup(env: Record<string, string | undefined> = { NODE_ENV: 'test' }) {
  const store = new MemoryViralLabStore();
  store.contents = [{
    id: 'c1',
    title: '为什么新手总在第一步做错',
    body: '为什么很多人第一步就做错了？先核对清单，再按顺序操作，最后检查结果。记得收藏。',
  }];
  store.published = [{
    id: 'p1',
    contentId: 'c1',
    title: '为什么新手总在第一步做错',
    body: '为什么很多人第一步就做错了？先核对清单，再按顺序操作，最后检查结果。记得收藏。',
    platform: 'xhs',
    metrics: { views: 8000, likes: 420, comments: 66, saves: 180, completionRate: 0.48 },
  }];
  const service = new ViralLabService(store, { env });
  return { store, service, controller: new ViralLabController(service) };
}

describe('爆款实验室接口', () => {
  it('未配置模型时能力接口标明规则引擎离线分析', () => {
    const { controller } = setup({ NODE_ENV: 'test' });
    const caps = controller.capabilities();
    expect(caps.modelConfigured).toBe(false);
    expect(caps.engineLabel).toContain('规则引擎离线分析');
    expect(caps.offlineFallback).toBe(true);
  });

  it('可诊断内容库作品，并一键复刻到多端草稿', async () => {
    const { controller, store } = setup();
    const req = { user: { tenantId: 't', sub: 'u' } };
    const sources = await controller.sources(req);
    expect(sources.contents).toHaveLength(1);
    expect(sources.published[0].metrics.views).toBe(8000);

    const diagnosed = await controller.diagnose(req, { contentId: 'c1' });
    expect(diagnosed.report.engineLabel).toContain('规则引擎离线分析');
    expect(diagnosed.report.overallScore).toBeGreaterThan(0);
    expect(diagnosed.costCny).toBe(0);

    const listed = await controller.list(req);
    expect(listed.reports).toHaveLength(1);

    const replica = await controller.replica(req, diagnosed.id, { platforms: ['xhs', 'douyin', 'wechat_mp'] });
    expect(replica.drafts).toHaveLength(3);
    expect(store.drafts.map((item) => item.platform)).toEqual(['xhs', 'douyin', 'wechat_mp']);
    expect(replica.lineage.diagnosisId).toBe(diagnosed.id);
    expect(replica.lineage.replicaDraftIds).toHaveLength(3);
    expect(replica.notice).toContain('草稿箱');

    const detail = await controller.detail(req, diagnosed.id);
    expect(detail.replicas).toHaveLength(3);
  });

  it('支持粘贴文本和已发布数据诊断，且不请求外部模型', async () => {
    const generateText = jest.fn();
    const store = new MemoryViralLabStore();
    store.published = [{
      id: 'p1',
      contentId: 'c1',
      title: '三步做好周末便当',
      body: '先准备食材。再按顺序加热。最后分装冷藏。记得收藏这份清单。',
      platform: 'douyin',
      metrics: { views: 5000, likes: 200, comments: 30, saves: 80, completionRate: 0.41 },
    }];
    const service = new ViralLabService(store, {
      env: { NODE_ENV: 'test', DEEPSEEK_API_KEY: 'should-not-be-used' },
      generateText,
    });
    const controller = new ViralLabController(service);
    const req = { user: { tenantId: 't', sub: 'u' } };
    const pasted = await controller.diagnose(req, {
      title: '三步做好周末便当',
      body: '先准备食材。再按顺序加热。最后分装冷藏。记得收藏这份清单。',
    });
    expect(pasted.sourceKind).toBe('paste');
    const published = await controller.diagnose(req, { publishTaskId: 'p1' });
    expect(published.sourceKind).toBe('publish');
    expect(published.report.metricsUsed).toBe(true);
    expect(generateText).not.toHaveBeenCalled();
  });

  it('没有诊断记录时列表为空', async () => {
    const { controller } = setup();
    const listed = await controller.list({ user: { tenantId: 't', sub: 'u' } });
    expect(listed.reports).toEqual([]);
  });
});
