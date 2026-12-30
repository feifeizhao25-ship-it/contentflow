/**
 * 备案号只显示主人配置的值。没配置就不显示号码，也不写占位号。
 * 自动续费说明只陈述现在的事实：没有自动扣款。价格仍以定价页为准，这里不新写价格。
 */
export const NO_AUTO_RENEW_NOTE = '当前没有自动续费，不会按周期扣款，也没有扣费前提醒。价格和周期以定价页展示的档位为准。到期后回到免费版。可以在本页注销账号，在账号管理里撤销平台授权。';

export const ICP_FILING_URL = 'https://beian.miit.gov.cn/';
export const PSB_FILING_URL = 'https://beian.mps.gov.cn/#/query/webSearch';
export const MPS_FILING_URL = 'https://beian.mps.gov.cn/';

/** 没配置，或值本身就是占位「待填入」。这种值不能当成备案号。 */
export function isPendingFiling(raw: string | null | undefined): boolean {
  const text = String(raw ?? '').trim();
  return !text || text.startsWith('待填入');
}

export function filingNumber(raw: string | null | undefined): string | null {
  const text = String(raw ?? '').trim();
  if (!text || text.length > 40) return null;
  if (!/^[\u3400-\u9fffA-Za-z0-9-]{5,40}$/.test(text)) return null;
  return text;
}

/** 配置了就显示号码；没配置或仍是「待填入」则返回空，由页脚隐藏该槽位。 */
export function filingSlot(raw: string | null | undefined, label: string): string {
  if (isPendingFiling(raw)) return '';
  return filingNumber(raw) ?? '';
}

/** 非空、不是「待填入」、并且符合备案号字符规则时，才当作已配置的号码。 */
export function configuredFilingNumber(raw: string | null | undefined): string | null {
  if (isPendingFiling(raw)) return null;
  return filingNumber(raw);
}

/** 从公安联网备案号里取出最长的一段数字，用作查询参数。没有数字就返回空。 */
export function psbRecordCode(number: string): string | null {
  const runs = String(number).match(/\d+/g);
  if (!runs?.length) return null;
  return runs.reduce((best, item) => (item.length > best.length ? item : best));
}

export function psbFilingHref(number: string, explicitCode?: string | null): string {
  const configured = String(explicitCode ?? '').trim();
  const code = /^\d{5,20}$/.test(configured) ? configured : psbRecordCode(number);
  if (!code) return MPS_FILING_URL;
  return `${PSB_FILING_URL}?code=${encodeURIComponent(code)}`;
}

/** 公安联网备案号：优先 MPS 变量，其次沿用既有 PSB 变量。都空则不展示。 */
export function configuredPsbFilingNumber(
  mpsFiling?: string | null,
  psbFiling?: string | null,
): string | null {
  return configuredFilingNumber(mpsFiling) ?? configuredFilingNumber(psbFiling);
}
