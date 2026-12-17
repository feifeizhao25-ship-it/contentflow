import { ledgerCostCny } from './usage.service';

describe('成本台账按人民币记账（第3轮：cost_est_usd 全为 0）', () => {
  it('有生成记录金额时直接用', () => {
    expect(ledgerCostCny({ costAmount: 0.0123, modelName: 'deepseek-flash' } as never)).toEqual({ cost_est_cny: 0.0123, model_name: 'deepseek-flash' });
  });
  it('没有金额时按 token 与价目表现算（deepseek-flash 高峰 2 元/8 元每百万）', () => {
    const r = ledgerCostCny({ modelName: 'deepseek-flash', tokensInput: 1000, tokensOutput: 2000 } as never);
    expect(r.cost_est_cny).toBeCloseTo((1000 * 2 + 2000 * 8) / 1_000_000, 6);
  });
  it('本地测试桩即使带了 token 也不记真实费用', () => {
    const r = ledgerCostCny({ modelProvider: 'local', modelName: 'local-stub', costAmount: 0, tokensInput: 1000, tokensOutput: 2000 } as never);
    expect(r).toEqual({ cost_est_cny: 0, model_name: 'local-stub' });
  });
  it('没有生成记录时为 0', () => {
    expect(ledgerCostCny(null)).toEqual({ cost_est_cny: 0, model_name: null });
  });
});
