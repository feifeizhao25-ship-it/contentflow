import { CN_PLANS, type ChinaPlanDefinition } from './plans.constant';

export type AppleIapProduct = {
  productId: string;
  planId: string;
  billingCycle: 'monthly' | 'yearly';
};

/** App Store 商品编号。价格仍以国内套餐表为准，这里只做编号映射。 */
export const APPLE_IAP_PRODUCTS: AppleIapProduct[] = CN_PLANS
  .filter((plan) => plan.id !== 'free' && plan.id !== 'enterprise' && !plan.custom)
  .flatMap((plan) => ([
    { productId: `cn.fenfaxia.${plan.id}.monthly`, planId: plan.id, billingCycle: 'monthly' as const },
    { productId: `cn.fenfaxia.${plan.id}.yearly`, planId: plan.id, billingCycle: 'yearly' as const },
  ]));

export function appleProductFor(productId: string): (AppleIapProduct & { plan: ChinaPlanDefinition }) | null {
  const mapped = APPLE_IAP_PRODUCTS.find((item) => item.productId === productId);
  if (!mapped) return null;
  const plan = CN_PLANS.find((item) => item.id === mapped.planId);
  if (!plan || plan.custom || plan.id === 'free') return null;
  return { ...mapped, plan };
}
