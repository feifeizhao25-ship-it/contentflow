import { CLIP_QUOTA_MESSAGE, clipQuotaExceeded, estimateClipCostCny } from './clip-cost';
import { MemoryClipStore } from './clip-store';
import { ClipService } from './clip.service';
import { fixture } from '../../common/provenance/test-fixtures';

describe('智能切片成本与超额拦截', () => {
  it('按分钟和片段数估算费用', () => {
    const cost = estimateClipCostCny(125, 4, { CLIP_STT_CNY_PER_MINUTE: '0.15', CLIP_RENDER_CNY_PER_CLIP: '0.2' });
    expect(cost.minutes).toBe(3);
    expect(cost.sttCny).toBe(0.45);
    expect(cost.renderCny).toBe(0.8);
    expect(cost.totalCny).toBe(1.25);
  });

  it('超过每日上限时判定拦截', () => {
    expect(clipQuotaExceeded(19.9, 0.2, { CLIP_DAILY_COST_CAP_CNY: '20' })).toBe(true);
    expect(clipQuotaExceeded(1, 0.2, { CLIP_DAILY_COST_CAP_CNY: '20' })).toBe(false);
  });

  it('当日费用已满时拒绝新任务', async () => {
    const store = new MemoryClipStore();
    store.cost = 20;
    const service = new ClipService(store, undefined, {
      env: { MINIMAX_CN_API_KEY: 'cn-key', CLIP_DAILY_COST_CAP_CNY: '20' },
      ffmpegPresent: () => true,
      transcribeImpl: async () => ({ text: '不会走到转写', duration: 1, segments: [] }),
    });
    await expect(service.create('t', 'u', { fileBuffer: fixture('video/mp4'), cropMode: 'center' }, { wait: true }))
      .rejects.toMatchObject({ status: 402 });
    try {
      await service.create('t', 'u', { fileBuffer: fixture('video/mp4') }, { wait: true });
    } catch (error: any) {
      expect(JSON.stringify(error.getResponse())).toContain(CLIP_QUOTA_MESSAGE);
    }
  });
});
