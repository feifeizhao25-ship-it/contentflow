import { ledgerCostCny, type AiGenerationDraft } from './usage.service';

export interface TextCostPrisma {
  costLedger?: { create?: (args: unknown) => Promise<unknown> };
}

export interface GeneratedTextCost {
  provider?: string | null;
  model?: string | null;
  cost_amount?: number | null;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null;
}

/**
 * 把一次真实文本模型调用写入 cost_ledger。
 * 本地桩、缺租户或数据库失败时直接返回，不打断分镜、改写或选题主流程。
 */
export async function recordTextCostSafe(
  prisma: TextCostPrisma | undefined,
  tenantId: string,
  generated: GeneratedTextCost | null | undefined,
  source = 'ai',
): Promise<void> {
  try {
    if (!tenantId || !generated) return;
    const provider = String(generated.provider || '').trim().toLowerCase();
    if (!provider || provider === 'local') return;
    const create = prisma?.costLedger?.create;
    if (typeof create !== 'function') return;
    const draft: AiGenerationDraft = {
      userId: '',
      generationType: source,
      inputParams: {},
      modelProvider: provider,
      modelName: generated.model ?? undefined,
      tokensInput: generated.usage?.prompt_tokens,
      tokensOutput: generated.usage?.completion_tokens,
      costAmount: generated.cost_amount ?? undefined,
      status: 'success',
    };
    const cost = ledgerCostCny(draft);
    await create({
      data: {
        tenant_id: tenantId,
        source,
        tokens_used: Number(generated.usage?.total_tokens) || 0,
        cost_est_usd: 0,
        cost_est_cny: cost.cost_est_cny,
        model_name: cost.model_name,
      },
    });
  } catch {
    /* 成本台账写失败不影响当前请求 */
  }
}
