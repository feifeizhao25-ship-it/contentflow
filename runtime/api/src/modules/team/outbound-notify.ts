export interface OutboundMessage {
  channel: 'email' | 'sms';
  kind: 'weekly' | 'approval';
  to: string;
}

export interface OutboundSender {
  send(message: OutboundMessage): Promise<void>;
}

export function outboundConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const email = Boolean(String(env.SMTP_HOST ?? '').trim());
  const sms = String(env.SMS_PROVIDER ?? '').trim().toLowerCase() === 'aliyun';
  return email || sms;
}

export async function sendOutbound(
  message: OutboundMessage,
  optedOut: boolean,
  env: NodeJS.ProcessEnv = process.env,
  sender?: OutboundSender,
): Promise<{ sent: false; notice: '待配置' | '已退订' } | { sent: true }> {
  if (optedOut) return { sent: false, notice: '已退订' };
  if (!outboundConfigured(env)) return { sent: false, notice: '待配置' };
  if (!sender) return { sent: false, notice: '待配置' };
  await sender.send(message);
  return { sent: true };
}
