import { recordTextCostSafe } from './record-text-cost';

describe('文本模型成本写入 cost_ledger', () => {
  it('真实 DeepSeek 调用会记账，数据库失败时不抛错', async () => {
    const create = jest.fn().mockResolvedValue({});
    await recordTextCostSafe(
      { costLedger: { create } },
      't1',
      { provider: 'deepseek', model: 'deepseek-flash', cost_amount: 0.0123, usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } },
      'storyboard',
    );
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenant_id: 't1',
        source: 'storyboard',
        tokens_used: 150,
        cost_est_usd: 0,
        cost_est_cny: 0.0123,
        model_name: 'deepseek-flash',
      }),
    });

    const failing = jest.fn().mockRejectedValue(new Error('db down'));
    await expect(recordTextCostSafe({ costLedger: { create: failing } }, 't1', { provider: 'deepseek', model: 'deepseek-flash', usage: { total_tokens: 3 } })).resolves.toBeUndefined();
  });

  it('本地桩调用不写入台账', async () => {
    const create = jest.fn();
    await recordTextCostSafe({ costLedger: { create } }, 't1', { provider: 'local', model: 'local-stub', cost_amount: 0, usage: { total_tokens: 8 } });
    expect(create).not.toHaveBeenCalled();
  });
});
