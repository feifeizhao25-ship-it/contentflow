/** 在线支付开关。默认关闭。关闭时不创建订单、不调用微信或支付宝。 */
export function onlinePaymentEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = String(env.ONLINE_PAYMENT_ENABLED ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

export function onlinePaymentClosedMessage(env: NodeJS.ProcessEnv = process.env): string {
  return env.MARKET_REGION === 'global'
    ? 'Online payment is off. No charge was made.'
    : '在线支付未开放。没有扣款。';
}
