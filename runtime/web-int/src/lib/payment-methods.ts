/** Payment providers from NEXT_PUBLIC_PAYMENT_METHODS, comma-separated. Unset stays empty. */
export function paymentMethodsFrom(raw: string | undefined | null): string[] {
  return String(raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function configuredPaymentMethods(env: { NEXT_PUBLIC_PAYMENT_METHODS?: string } = process.env): string[] {
  return paymentMethodsFrom(env.NEXT_PUBLIC_PAYMENT_METHODS);
}
