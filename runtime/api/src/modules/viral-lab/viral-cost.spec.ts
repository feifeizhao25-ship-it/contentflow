import { HttpException } from '@nestjs/common';
import {
  VIRAL_LAB_QUOTA_MESSAGE,
  estimateDiagnoseCostCny,
  estimateReplicaCostCny,
  viralLabQuotaExceeded,
} from './viral-cost';
import { MemoryViralLabStore } from './viral-lab-store';
import { ViralLabService } from './viral-lab.service';

describe('爆款实验室成本与超额拦截', () => {
  it('规则引擎离线分析不计模型费用', () => {
    expect(estimateDiagnoseCostCny(false).totalCny).toBe(0);
    expect(estimateReplicaCostCny(3, false).totalCny).toBe(0);
  });

  it('模型分析按诊断和平台数估算费用', () => {
    const diagnose = estimateDiagnoseCostCny(true, { VIRAL_LAB_DIAGNOSE_CNY: '0.08' });
    const replica = estimateReplicaCostCny(2, true, { VIRAL_LAB_REPLICA_CNY_PER_PLATFORM: '0.04' });
    expect(diagnose.totalCny).toBe(0.08);
    expect(replica.totalCny).toBe(0.08);
  });

  it('超过每日上限时判定拦截', () => {
    expect(viralLabQuotaExceeded(9.95, 0.08, { VIRAL_LAB_DAILY_COST_CAP_CNY: '10' })).toBe(true);
    expect(viralLabQuotaExceeded(1, 0.08, { VIRAL_LAB_DAILY_COST_CAP_CNY: '10' })).toBe(false);
  });

  it('当日费用已满且将调用模型时拒绝新诊断', async () => {
    const store = new MemoryViralLabStore();
    store.cost = 10;
    const service = new ViralLabService(store, {
      env: {
        NODE_ENV: 'development',
        DEEPSEEK_API_KEY: 'dk',
        VIRAL_LAB_DAILY_COST_CAP_CNY: '10',
      },
      generateText: async () => {
        throw new Error('不应请求模型');
      },
    });
    await expect(service.diagnose('t', 'u', { title: '三步做好便当', body: '先准备食材，再按顺序加热，最后分装冷藏。' }))
      .rejects.toMatchObject({ status: 402 });
    try {
      await service.diagnose('t', 'u', { title: '三步做好便当', body: '先准备食材，再按顺序加热，最后分装冷藏。' });
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect(JSON.stringify((error as HttpException).getResponse())).toContain(VIRAL_LAB_QUOTA_MESSAGE);
    }
  });
});
