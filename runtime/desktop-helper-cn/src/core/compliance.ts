/** 合规红线：不导出平台登录态，不代点发布，不调用平台私有发布接口。 */

export const FORBIDDEN_SECRET_KEYS = [
  'cookie',
  'cookies',
  'session',
  'sessions',
  'token',
  'tokens',
  'password',
  'authorization',
  'localstorage',
  'set-cookie',
] as const;

export const PRIVATE_PUBLISH_API_MARKERS = [
  '/web_api/sns/v',
  '/aweme/v1/web/commit',
  '/x/vu/web/add',
  '/cgi-bin/masssend',
] as const;

export const HUMAN_PUBLISH_NOTICE =
  '请在对应账号窗口核对标题、正文和素材后，亲自点击平台「发布」。助手不会代点发布，也不会读取或导出平台登录信息。';

export function rejectSecretFields(raw: unknown, path = ''): void {
  if (!raw || typeof raw !== 'object') return;
  if (Array.isArray(raw)) {
    raw.forEach((item, index) => rejectSecretFields(item, `${path}[${index}]`));
    return;
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_SECRET_KEYS.includes(key.toLowerCase() as (typeof FORBIDDEN_SECRET_KEYS)[number])) {
      throw new Error('交接内容不能包含登录信息或会话字段');
    }
    rejectSecretFields(value, path ? `${path}.${key}` : key);
  }
}

export function assertNoPrivatePublishApi(source: string): void {
  for (const marker of PRIVATE_PUBLISH_API_MARKERS) {
    if (source.includes(marker)) {
      throw new Error('检测到平台内部发布接口调用，已拒绝');
    }
  }
}

export function assertNoCookieAccess(source: string): void {
  if (/document\.cookie|session\.cookies|cookies\.get|exportCookies|getCookies/i.test(source)) {
    throw new Error('检测到读取或导出登录信息的代码，已拒绝');
  }
}

export function assertHumanPublishOnly(action: string): void {
  const text = String(action || '');
  if (/auto[-_ ]?publish|clickPublish|代点发布|自动点击发布/i.test(text)) {
    throw new Error('禁止绕过人工确认自动发布');
  }
}
