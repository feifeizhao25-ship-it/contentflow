/** 在线支付渠道。来自 NEXT_PUBLIC_PAYMENT_METHODS，逗号分隔。不填就是空，不在代码里写死渠道。 */
export function paymentMethodsFrom(raw: string | undefined | null): string[] {
  return String(raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function configuredPaymentMethods(env: { NEXT_PUBLIC_PAYMENT_METHODS?: string } = process.env): string[] {
  return paymentMethodsFrom(env.NEXT_PUBLIC_PAYMENT_METHODS);
}
