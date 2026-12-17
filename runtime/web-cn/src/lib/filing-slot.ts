/**
 * 备案号只显示主人配置的值。没配置就不显示号码，也不写占位号。
 * 自动续费说明只陈述现在的事实：没有自动扣款。价格仍以定价页为准，这里不新写价格。
 */
export const NO_AUTO_RENEW_NOTE = '当前没有自动续费，不会按周期扣款，也没有扣费前提醒。价格和周期以定价页展示的档位为准。到期后回到免费版。可以在本页注销账号，在账号管理里撤销平台授权。';

/** 配置了就显示号码；没配置就显示待填入，不写假编号。 */
export function filingSlot(raw: string | null | undefined, label: string): string {
  return filingNumber(raw) ?? `待填入：${label}`;
}

export function filingNumber(raw: string | null | undefined): string | null {
  const text = String(raw ?? '').trim();
  if (!text || text.length > 40) return null;
  if (!/^[\u3400-\u9fffA-Za-z0-9-]{5,40}$/.test(text)) return null;
  return text;
}
