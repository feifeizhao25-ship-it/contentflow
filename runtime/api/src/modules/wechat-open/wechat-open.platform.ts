import { randomBytes } from 'crypto';
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { aiTextLabel } from '../../common/ai-content-label';
import { decryptSecret, encryptSecret } from '../developer/webhook-delivery';
import {
  WECHAT_OPEN_LEGACY_HINT,
  WECHAT_TOKEN_KEY_MISSING,
  legacyMpConfigured,
  readWechatOpenConfig,
  type WechatOpenCredentials,
} from './wechat-open.config';
import {
  buildWechatTextReply,
  classifyWechatEvent,
  decryptWechatMessage,
  encryptWechatReply,
  extractEncrypt,
  safeEqualHex,
  wechatSha1,
  xmlText,
} from './wechat-open.crypto';

const API = 'https://api.weixin.qq.com';
const LOGIN_PAGE = 'https://mp.weixin.qq.com/cgi-bin/componentloginpage';
const TICKET_KEY = 'wechat:open:component_verify_ticket';
const COMPONENT_TOKEN_KEY = 'wechat:open:component_access_token';
const PREAUTH_KEY = 'wechat:open:pre_auth_code';
const LEGACY_TOKEN_KEY = 'wechat:open:legacy_access_token';
const STATE_PREFIX = 'wechat:open:oauth-state:';
const STATE_TTL_SEC = 600;
const TICKET_TTL_SEC = 12 * 60 * 60;
const TOKEN_SKEW_MS = 120_000;
const IMAGE_CONTENT_MAX = 1_000_000;
const IMAGE_COVER_MAX = 10_000_000;

export type WechatFail = { ok: false; message: string };
export type WechatPass<T> = { ok: true } & T;

export interface WechatRedis {
  get(key: string): Promise<string | null>;
  setex(key: string, seconds: number, value: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

export interface StoredWechatAccount {
  id: string;
  tenantId: string;
  authorizerAppId: string;
  nickname: string;
  avatarUrl: string | null;
  accountType: string | null;
  status: string;
  accessCipher: string | null;
  refreshCipher: string | null;
  expiresAt: number | null;
  authType?: string | null;
}

export interface UpsertWechatAccount {
  tenantId: string;
  userId: string;
  authorizerAppId: string;
  nickname: string;
  avatarUrl: string | null;
  accountType: string | null;
  accessCipher: string;
  refreshCipher: string;
  expiresAt: number;
  authType?: string;
}

export interface WechatContentSnapshot {
  id: string;
  title: string;
  body: string;
  bodyHtml: string;
  coverUrl: string | null;
  status: string;
  source: string;
}

export interface WechatTaskRecord {
  tenantId: string;
  userId: string;
  contentId: string;
  accountId: string | null;
  status: 'wechat_draft' | 'published' | 'failed';
  mediaId?: string;
  publishId?: string;
  errorMessage?: string;
}

export interface WechatOpenPorts {
  env: NodeJS.ProcessEnv;
  redis: WechatRedis;
  fetchImpl: typeof fetch;
  now(): number;
  loadTicketCipher(): Promise<string | null>;
  saveTicketCipher(cipher: string): Promise<void>;
  listAccounts(tenantId: string): Promise<StoredWechatAccount[]>;
  findAccount(tenantId: string, id: string): Promise<StoredWechatAccount | null>;
  findAccountByAppId(tenantId: string, appId: string): Promise<StoredWechatAccount | null>;
  upsertAccount(input: UpsertWechatAccount): Promise<StoredWechatAccount>;
  unbindAccount(tenantId: string, id: string): Promise<boolean>;
  findContent(tenantId: string, contentId: string): Promise<WechatContentSnapshot | null>;
  recordTask(input: WechatTaskRecord): Promise<void>;
  assertCanBind(tenantId: string): Promise<{ ok: true } | WechatFail>;
  checkPublishQuota(tenantId: string): Promise<{ ok: true } | WechatFail>;
  recordPublish(tenantId: string): Promise<void>;
  reviewContent?(text: string, riskAcknowledged: boolean): { ok: true } | WechatFail;
}

export interface PublicWechatAccount {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  accountType: string | null;
  authorizerAppId: string;
  status: string;
  bindMethod: string;
}

export function toPublicAccount(row: StoredWechatAccount): PublicWechatAccount {
  return {
    id: row.id,
    nickname: row.nickname || '未命名公众号',
    avatarUrl: row.avatarUrl,
    accountType: row.accountType,
    authorizerAppId: row.authorizerAppId,
    status: row.status,
    bindMethod: row.authType === 'app_secret' ? '开发者凭证' : '扫码授权',
  };
}

export type WechatPushInput = {
  timestamp?: string;
  nonce?: string;
  msgSignature?: string;
  raw?: string;
  body?: unknown;
};

export type WechatCallbackOk = {
  ok: true;
  reply: string;
  xml?: boolean;
  followUp?: () => Promise<void>;
};

export type WechatCallbackResult = WechatCallbackOk | WechatFail;

const QUERY_AUTH_PREFIX = 'QUERY_AUTH_CODE:';
const TESTCOMPONENT_TEXT = 'TESTCOMPONENT_MSG_TYPE_TEXT';
const TESTCOMPONENT_REPLY = 'TESTCOMPONENT_MSG_TYPE_TEXT_callback';

export function realNamePublishBlock(
  user: { status?: string; phone_verified?: boolean; real_name_verified?: boolean } | null,
  required: boolean,
): string | null {
  if (!required) return null;
  if (!user || user.status !== 'active') return '账号不存在或已注销';
  if (!user.phone_verified) return '发布内容前请先绑定并验证手机号';
  if (!user.real_name_verified) return '发布内容前需要完成实名认证';
  return null;
}

function fail(message: string): WechatFail {
  return { ok: false, message };
}

function wechatFail(body: { errcode?: number } | null | undefined, fallback: string): string | null {
  const code = Number(body?.errcode ?? 0);
  if (!code) return null;
  const known: Record<number, string> = {
    40001: '公众号授权已失效，请重新授权绑定',
    40014: '公众号授权已失效，请重新授权绑定',
    42001: '公众号授权已过期，请重新授权绑定',
    61003: '公众号尚未授权给第三方平台，请重新扫码授权',
    61004: '微信开放平台 IP 白名单未包含本服务器',
    40164: '微信开放平台 IP 白名单未包含本服务器',
    40013: '公众号应用编号不正确，请核对后重试',
    40125: '公众号应用密钥不正确，请核对后重试',
    40132: '公众号应用密钥不正确，请核对后重试',
    45009: '微信接口调用次数已达上限，请稍后再试',
    40007: '图片素材无效，请更换封面后重试',
    40113: '封面图片不符合公众号要求，请更换后重试',
  };
  return known[code] ?? fallback;
}

function serviceTypeLabel(id: unknown): string {
  const value = Number(id);
  if (value === 2) return '服务号';
  if (value === 0 || value === 1) return '订阅号';
  return '公众号';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toWechatHtml(body: string, source: string): string {
  const raw = String(body ?? '').trim();
  const labelled = source === 'ai' && !raw.includes(aiTextLabel()) ? `${aiTextLabel()}\n${raw}` : raw;
  const html = /<[a-z][\s\S]*>/i.test(labelled)
    ? labelled
    : labelled.split(/\n{2,}/).map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br/>')}</p>`).join('');
  return html || '<p></p>';
}

function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:');
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return true;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function assertPublicImageUrl(raw: string): URL | WechatFail {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail('封面或正文图片地址不正确，请使用可公开访问的 https 图片');
  }
  if (url.protocol !== 'https:' || url.username || url.password || isPrivateHost(url.hostname)) {
    return fail('封面或正文图片地址不正确，请使用可公开访问的 https 图片');
  }
  return url;
}

function extensionFor(mime: string): string {
  if (mime.includes('png')) return 'png';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('webp')) return 'webp';
  return 'jpg';
}

export class WechatOpenPlatform {
  constructor(private readonly ports: WechatOpenPorts) {}

  verifyUrl(query: { timestamp?: string; nonce?: string; echostr?: string; signature?: string; msgSignature?: string }): { ok: true; echo: string } | WechatFail {
    const config = readWechatOpenConfig(this.ports.env);
    if (!config.configured) return fail(config.message);
    const timestamp = String(query.timestamp ?? '');
    const nonce = String(query.nonce ?? '');
    const echostr = String(query.echostr ?? '');
    const msgSignature = String(query.msgSignature ?? '');
    const signature = String(query.signature ?? '');
    if (!timestamp || !nonce || !echostr) return fail('微信地址校验参数不完整');
    const creds = config.credentials;
    const given = msgSignature || signature;
    const expected = msgSignature
      ? wechatSha1([creds.token, timestamp, nonce, echostr])
      : wechatSha1([creds.token, timestamp, nonce]);
    if (!given || !safeEqualHex(expected, given)) return fail('微信消息验签失败');
    if (!msgSignature && echostr.length <= 64) return { ok: true, echo: echostr };
    try {
      return { ok: true, echo: decryptWechatMessage(echostr, creds.encodingAesKey, creds.appId).message };
    } catch (error) {
      return fail(error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '微信消息解密失败');
    }
  }

  async receivePush(input: WechatPushInput): Promise<{ ok: true; stored: boolean } | WechatFail> {
    const opened = this.openPush(input);
    if (!opened.ok) return opened;
    const event = classifyWechatEvent(opened.message);
    if (event.kind === 'ignore') return { ok: true, stored: false };
    if (event.kind === 'invalid') return fail('微信推送里没有验证票据');
    await this.storeTicket(event.ticket);
    return { ok: true, stored: true };
  }

  /**
   * 授权事件 URL 与 `$APPID$` 消息 URL 共用：票据落库回 success；
   * 全网发布文本用例回加密 XML；QUERY_AUTH_CODE 先回空串再走客服接口。
   */
  async receiveCallback(input: WechatPushInput): Promise<WechatCallbackResult> {
    const opened = this.openPush(input);
    if (!opened.ok) return opened;
    const infoType = xmlText(opened.message, 'InfoType');
    if (infoType || xmlText(opened.message, 'ComponentVerifyTicket')) {
      const stored = await this.receivePush(input);
      if (!stored.ok) return stored;
      return { ok: true, reply: 'success' };
    }
    return this.replyAuthorizerMessage(opened.message, opened.creds, input);
  }

  private openPush(input: WechatPushInput):
    | { ok: true; message: string; creds: WechatOpenCredentials }
    | WechatFail {
    const config = readWechatOpenConfig(this.ports.env);
    if (!config.configured) return fail(config.message);
    const raw = String(input.raw ?? '');
    const encrypt = extractEncrypt(raw, input.body);
    if (!encrypt) return fail('微信推送缺少加密内容');
    const creds = config.credentials;
    const expected = wechatSha1([creds.token, String(input.timestamp ?? ''), String(input.nonce ?? ''), encrypt]);
    if (!safeEqualHex(expected, String(input.msgSignature ?? ''))) return fail('微信消息验签失败');
    try {
      const message = decryptWechatMessage(encrypt, creds.encodingAesKey, creds.appId).message;
      return { ok: true, message, creds };
    } catch (error) {
      return fail(error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '微信消息解密失败');
    }
  }

  private replyAuthorizerMessage(
    message: string,
    creds: WechatOpenCredentials,
    input: WechatPushInput,
  ): WechatCallbackResult {
    const content = xmlText(message, 'Content');
    const fromUser = xmlText(message, 'FromUserName');
    const toUser = xmlText(message, 'ToUserName');
    if (content === TESTCOMPONENT_TEXT && fromUser && toUser) {
      const timestamp = String(Math.floor(this.ports.now() / 1000));
      const nonce = String(input.nonce ?? '') || randomBytes(8).toString('hex');
      const plain = buildWechatTextReply(fromUser, toUser, TESTCOMPONENT_REPLY, Number(timestamp));
      return {
        ok: true,
        xml: true,
        reply: encryptWechatReply(plain, creds.appId, creds.encodingAesKey, creds.token, timestamp, nonce),
      };
    }
    if (content.startsWith(QUERY_AUTH_PREFIX) && fromUser) {
      const authCode = content.slice(QUERY_AUTH_PREFIX.length).trim();
      return {
        ok: true,
        reply: '',
        followUp: () => this.replyQueryAuthCode(creds, authCode, fromUser),
      };
    }
    return { ok: true, reply: 'success' };
  }

  private async replyQueryAuthCode(creds: WechatOpenCredentials, authCode: string, openId: string): Promise<void> {
    if (!authCode || !openId) return;
    const component = await this.componentAccessToken(creds);
    if (!component.ok) return;
    const queried = await this.postJson(`${API}/cgi-bin/component/api_query_auth?component_access_token=${encodeURIComponent(component.token)}`, {
      component_appid: creds.appId,
      authorization_code: authCode,
    });
    const accessToken = String(queried?.authorization_info?.authorizer_access_token ?? '').trim();
    if (!accessToken) return;
    await this.postJson(`${API}/cgi-bin/message/custom/send?access_token=${encodeURIComponent(accessToken)}`, {
      touser: openId,
      msgtype: 'text',
      text: { content: `${authCode}_from_api` },
    });
  }

  async connectionStatus(tenantId: string): Promise<WechatPass<{ configured: boolean; legacyReady: boolean; message: string; accounts: PublicWechatAccount[] }>> {
    const config = readWechatOpenConfig(this.ports.env);
    const legacyReady = legacyMpConfigured(this.ports.env);
    const accounts = (await this.ports.listAccounts(tenantId))
      .filter((row) => row.status !== 'deleted')
      .map(toPublicAccount);
    const credentialBound = accounts.some((row) => row.bindMethod === '开发者凭证');
    let message = '';
    if (!config.configured && !legacyReady && !credentialBound) {
      message = `${config.message}${WECHAT_OPEN_LEGACY_HINT}也可以填写该公众号的应用编号和应用密钥完成绑定。未配置时不会伪造成功。`;
    } else if (!config.configured && !legacyReady && credentialBound) {
      message = '已用开发者凭证绑定公众号，可以保存到官方草稿箱。第三方平台扫码授权尚未配置，不影响凭证绑定。';
    } else if (!config.configured) message = `${config.message}当前仍可使用已配置的单个公众号保存草稿或发布。`;
    return { ok: true, configured: config.configured || credentialBound || legacyReady, legacyReady, message, accounts };
  }

  async bindCredentials(tenantId: string, userId: string, appIdRaw: string, secretRaw: string, nicknameRaw?: string): Promise<WechatPass<{ account: PublicWechatAccount }> | WechatFail> {
    const appId = String(appIdRaw ?? '').trim();
    const secret = String(secretRaw ?? '').trim();
    if (!/^wx[a-zA-Z0-9]{8,30}$/.test(appId)) return fail('请填写正确的公众号应用编号');
    if (secret.length < 8 || secret.length > 128) return fail('请填写公众号应用密钥');
    const token = await this.credentialToken(appId, secret);
    if (!token.ok) return token;
    const existing = await this.ports.findAccountByAppId(tenantId, appId);
    if (!existing || existing.status === 'deleted') {
      const quota = await this.ports.assertCanBind(tenantId);
      if (!quota.ok) return quota;
    }
    const sealed = this.seal(secret);
    if (!sealed.ok) return sealed;
    const nickname = String(nicknameRaw ?? '').trim() || existing?.nickname || '未命名公众号';
    const saved = await this.ports.upsertAccount({
      tenantId,
      userId,
      authorizerAppId: appId,
      nickname,
      avatarUrl: existing?.avatarUrl ?? null,
      accountType: existing?.accountType ?? '公众号',
      accessCipher: sealed.cipher,
      refreshCipher: '',
      expiresAt: this.ports.now() + 7000_000,
      authType: 'app_secret',
    });
    return { ok: true, account: toPublicAccount(saved) };
  }

  async createAuthUrl(tenantId: string, userId: string): Promise<WechatPass<{ configured: boolean; message: string; authUrl: string | null }>> {
    const config = readWechatOpenConfig(this.ports.env);
    if (!config.configured) return { ok: true, configured: false, message: config.message, authUrl: null };
    const pre = await this.preAuthCode(config.credentials);
    if (!pre.ok) return { ok: true, configured: true, message: pre.message, authUrl: null };
    const state = randomBytes(24).toString('base64url');
    const exp = this.ports.now() + STATE_TTL_SEC * 1000;
    await this.ports.redis.setex(STATE_PREFIX + state, STATE_TTL_SEC, JSON.stringify({ tenantId, userId, exp }));
    const redirect = new URL(config.credentials.redirectUri);
    redirect.searchParams.set('state', state);
    const page = new URL(LOGIN_PAGE);
    page.searchParams.set('component_appid', config.credentials.appId);
    page.searchParams.set('pre_auth_code', pre.code);
    page.searchParams.set('redirect_uri', redirect.toString());
    page.searchParams.set('auth_type', '1');
    page.searchParams.set('state', state);
    return { ok: true, configured: true, message: '', authUrl: page.toString() };
  }

  async bindAccount(tenantId: string, userId: string, authCode: string, state: string): Promise<WechatPass<{ account: PublicWechatAccount }> | WechatFail> {
    const config = readWechatOpenConfig(this.ports.env);
    if (!config.configured) return fail(config.message);
    const stateCheck = await this.consumeState(state, tenantId, userId);
    if (!stateCheck.ok) return stateCheck;
    const code = String(authCode ?? '').trim();
    if (!code) return fail('缺少微信授权码，请重新扫码授权');
    const component = await this.componentAccessToken(config.credentials);
    if (!component.ok) return component;
    const queried = await this.postJson(`${API}/cgi-bin/component/api_query_auth?component_access_token=${encodeURIComponent(component.token)}`, {
      component_appid: config.credentials.appId,
      authorization_code: code,
    });
    const info = queried?.authorization_info ?? {};
    const authorizerAppId = String(info.authorizer_appid ?? '').trim();
    const accessToken = String(info.authorizer_access_token ?? '').trim();
    const refreshToken = String(info.authorizer_refresh_token ?? '').trim();
    const expiresIn = Number(info.expires_in ?? 0);
    if (!authorizerAppId || !accessToken || !refreshToken) {
      return fail(wechatFail(queried, '换取公众号授权没有成功，请重新扫码授权') ?? '换取公众号授权没有成功，请重新扫码授权');
    }
    const profile = await this.postJson(`${API}/cgi-bin/component/api_get_authorizer_info?component_access_token=${encodeURIComponent(component.token)}`, {
      component_appid: config.credentials.appId,
      authorizer_appid: authorizerAppId,
    });
    const authorizer = profile?.authorizer_info ?? {};
    const nickname = String(authorizer.nick_name ?? '').trim() || '未命名公众号';
    const avatarUrl = String(authorizer.head_img ?? '').trim() || null;
    const accountType = serviceTypeLabel(authorizer.service_type_info?.id);
    const sealedAccess = this.seal(accessToken);
    const sealedRefresh = this.seal(refreshToken);
    if (!sealedAccess.ok) return sealedAccess;
    if (!sealedRefresh.ok) return sealedRefresh;
    const existing = await this.ports.findAccountByAppId(tenantId, authorizerAppId);
    if (!existing || existing.status === 'deleted') {
      const quota = await this.ports.assertCanBind(tenantId);
      if (!quota.ok) return quota;
    }
    const saved = await this.ports.upsertAccount({
      tenantId,
      userId,
      authorizerAppId,
      nickname,
      avatarUrl,
      accountType,
      accessCipher: sealedAccess.cipher,
      refreshCipher: sealedRefresh.cipher,
      expiresAt: this.ports.now() + Math.max(60, expiresIn) * 1000,
    });
    return { ok: true, account: toPublicAccount(saved) };
  }

  async unbindAccount(tenantId: string, id: string): Promise<WechatPass<{ unbound: true }> | WechatFail> {
    const existing = await this.ports.findAccount(tenantId, id);
    if (!existing || existing.status === 'deleted') return fail('公众号绑定不存在');
    const removed = await this.ports.unbindAccount(tenantId, id);
    if (!removed) return fail('解绑公众号没有成功，请稍后重试');
    return { ok: true, unbound: true };
  }

  async saveDraft(input: { tenantId: string; userId: string; contentId: string; accountId?: string; riskAcknowledged?: boolean }): Promise<WechatPass<{ status: 'draft'; mediaId: string; accountId: string | null; message: string }> | WechatFail> {
    const prepared = await this.prepareArticle(input);
    if (!prepared.ok) return prepared;
    const drafted = await this.createDraft(prepared.token, prepared.article);
    if (!drafted.ok) {
      await this.remember({ ...input, accountId: prepared.accountId, status: 'failed', errorMessage: drafted.message });
      return drafted;
    }
    await this.remember({ ...input, accountId: prepared.accountId, status: 'wechat_draft', mediaId: drafted.mediaId });
    return { ok: true, status: 'draft', mediaId: drafted.mediaId, accountId: prepared.accountId, message: '已保存到公众号草稿箱' };
  }

  async confirmPublish(input: { tenantId: string; userId: string; contentId: string; accountId?: string; mediaId?: string; confirmed?: boolean; riskAcknowledged?: boolean }): Promise<WechatPass<{ status: 'published'; mediaId: string; publishId: string; accountId: string | null; message: string }> | WechatFail> {
    if (input.confirmed !== true) return fail('请先确认后再发布到公众号');
    const access = await this.resolveAccess(input.tenantId, input.accountId);
    if (!access.ok) return access;
    let mediaId = String(input.mediaId ?? '').trim();
    if (!mediaId) {
      const drafted = await this.saveDraft(input);
      if (!drafted.ok) return drafted;
      mediaId = drafted.mediaId;
    } else {
      const content = await this.ports.findContent(input.tenantId, input.contentId);
      if (!content) return fail('内容不存在');
      if (content.status !== 'approved' && content.status !== 'published') return fail('内容未通过审核');
      const review = this.review([content.title, content.body, content.bodyHtml].filter(Boolean).join('\n'), input.riskAcknowledged === true);
      if (!review.ok) return review;
    }
    const quota = await this.ports.checkPublishQuota(input.tenantId);
    if (!quota.ok) return fail(mediaId ? `草稿已保存（草稿编号 ${mediaId}）。${quota.message}` : quota.message);
    const submitted = await this.postJson(`${API}/cgi-bin/freepublish/submit?access_token=${encodeURIComponent(access.token)}`, { media_id: mediaId });
    const publishId = String(submitted?.publish_id ?? '').trim();
    const problem = wechatFail(submitted, '公众号发布没有成功，请到公众平台核对后再试');
    if (problem || !publishId) {
      const message = problem ?? '公众号发布没有返回发布编号';
      await this.remember({ ...input, accountId: access.accountId, status: 'failed', mediaId, errorMessage: message });
      return fail(message);
    }
    await this.ports.recordPublish(input.tenantId);
    await this.remember({ ...input, accountId: access.accountId, status: 'published', mediaId, publishId });
    return { ok: true, status: 'published', mediaId, publishId, accountId: access.accountId, message: '已提交公众号发布' };
  }

  private review(text: string, riskAcknowledged: boolean): { ok: true } | WechatFail {
    if (this.ports.reviewContent) return this.ports.reviewContent(text, riskAcknowledged);
    const result = evaluateDomesticContent(text);
    if (!result.passed) return fail('内容未通过国内版发布前检查。这不是法律意见。');
    if (result.level === 'risk' && !riskAcknowledged) return fail('请确认你已自行核对风险后再发布到公众号。这不是法律意见。');
    return { ok: true };
  }

  private async prepareArticle(input: { tenantId: string; contentId: string; accountId?: string; riskAcknowledged?: boolean }): Promise<WechatPass<{ token: string; accountId: string | null; article: { title: string; digest: string; content: string; thumbMediaId: string } }> | WechatFail> {
    const access = await this.resolveAccess(input.tenantId, input.accountId);
    if (!access.ok) return access;
    const content = await this.ports.findContent(input.tenantId, input.contentId);
    if (!content) return fail('内容不存在');
    if (content.status !== 'approved' && content.status !== 'published') return fail('内容未通过审核');
    const review = this.review([content.title, content.body, content.bodyHtml].filter(Boolean).join('\n'), input.riskAcknowledged === true);
    if (!review.ok) return review;
    const title = String(content.title ?? '').trim() || '未命名内容';
    if ([...title].length > 64) return fail('标题超过公众号限制（64 字）');
    const sourceHtml = String(content.bodyHtml || content.body || '').trim();
    if (!plainText(sourceHtml)) return fail('请先写好正文再保存到公众号草稿箱');
    const cover = String(content.coverUrl ?? '').trim();
    if (!cover) return fail('请先设置封面后再保存到公众号草稿箱');
    const html = toWechatHtml(sourceHtml, content.source);
    if (html.length > 20000) return fail('正文超过公众号草稿长度限制');
    const thumb = await this.uploadMaterial(access.token, cover, 'cover');
    if (!thumb.ok || !thumb.mediaId) return thumb.ok ? fail('封面上传到公众号没有返回素材编号') : thumb;
    const rewritten = await this.rewriteImages(access.token, html);
    if (!rewritten.ok) return rewritten;
    const digest = [...plainText(rewritten.html)].slice(0, 120).join('');
    return {
      ok: true,
      token: access.token,
      accountId: access.accountId,
      article: { title, digest, content: rewritten.html, thumbMediaId: thumb.mediaId },
    };
  }

  private async createDraft(token: string, article: { title: string; digest: string; content: string; thumbMediaId: string }): Promise<WechatPass<{ mediaId: string }> | WechatFail> {
    const drafted = await this.postJson(`${API}/cgi-bin/draft/add?access_token=${encodeURIComponent(token)}`, {
      articles: [{
        title: article.title,
        author: '',
        digest: article.digest,
        content: article.content,
        content_source_url: '',
        thumb_media_id: article.thumbMediaId,
        need_open_comment: 0,
        only_fans_can_comment: 0,
      }],
    });
    const mediaId = String(drafted?.media_id ?? '').trim();
    if (!mediaId) return fail(wechatFail(drafted, '创建公众号草稿没有成功，请稍后重试') ?? '创建公众号草稿没有成功，请稍后重试');
    return { ok: true, mediaId };
  }

  private async resolveAccess(tenantId: string, accountId?: string): Promise<WechatPass<{ token: string; accountId: string | null }> | WechatFail> {
    const wanted = String(accountId ?? '').trim();
    const config = readWechatOpenConfig(this.ports.env);
    if (wanted) {
      const account = await this.ports.findAccount(tenantId, wanted);
      if (!account || account.status === 'deleted') {
        if (!config.configured) return fail(config.message);
        return fail('请选择已绑定的公众号');
      }
      if (account.authType === 'app_secret') {
        const token = await this.accountCredentialToken(account);
        if (!token.ok) return token;
        return { ok: true, token: token.token, accountId: account.id };
      }
      if (!config.configured) return fail(config.message);
      const token = await this.authorizerToken(config.credentials, account);
      if (!token.ok) return token;
      return { ok: true, token: token.token, accountId: account.id };
    }
    const bound = (await this.ports.listAccounts(tenantId)).filter((row) => row.status !== 'deleted');
    const credential = bound.find((row) => row.authType === 'app_secret');
    if (credential) {
      const token = await this.accountCredentialToken(credential);
      if (!token.ok) return token;
      return { ok: true, token: token.token, accountId: credential.id };
    }
    if (legacyMpConfigured(this.ports.env)) {
      const token = await this.legacyToken();
      if (!token.ok) return token;
      return { ok: true, token: token.token, accountId: null };
    }
    if (bound.length === 1 && config.configured) {
      const token = await this.authorizerToken(config.credentials, bound[0]);
      if (!token.ok) return token;
      return { ok: true, token: token.token, accountId: bound[0].id };
    }
    if (!config.configured) return fail(`${config.message}${WECHAT_OPEN_LEGACY_HINT}也可以填写该公众号的应用编号和应用密钥。`);
    return fail('请选择已绑定的公众号');
  }

  private async accountCredentialToken(account: StoredWechatAccount): Promise<WechatPass<{ token: string }> | WechatFail> {
    if (!account.accessCipher) return fail('公众号开发者凭证已失效，请重新填写应用编号和应用密钥');
    const opened = this.open(account.accessCipher);
    if (!opened.ok) return fail('公众号开发者凭证无法读取，请重新填写应用编号和应用密钥');
    return this.credentialToken(account.authorizerAppId, opened.plain);
  }

  private async credentialToken(appId: string, secret: string): Promise<WechatPass<{ token: string }> | WechatFail> {
    const cacheKey = `wechat:mp:cred:${appId}`;
    const cached = await this.ports.redis.get(cacheKey);
    if (cached) return { ok: true, token: cached };
    let json: { access_token?: string; expires_in?: number; errcode?: number } = {};
    try {
      const response = await this.ports.fetchImpl(`${API}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(secret)}`);
      json = await response.json();
    } catch {
      return fail('微信接口暂时不可用，请稍后重试');
    }
    const token = String(json.access_token ?? '').trim();
    if (!token) return fail(wechatFail(json, '公众号凭证校验没有成功，请核对企业主体、认证状态和 IP 白名单') ?? '公众号凭证校验没有成功，请核对企业主体、认证状态和 IP 白名单');
    const ttl = Math.max(60, Math.min(Number(json.expires_in ?? 7200), 7200) - 120);
    await this.ports.redis.setex(cacheKey, ttl, token);
    return { ok: true, token };
  }

  private async authorizerToken(creds: WechatOpenCredentials, account: StoredWechatAccount): Promise<WechatPass<{ token: string }> | WechatFail> {
    if (account.accessCipher && account.expiresAt && account.expiresAt > this.ports.now() + TOKEN_SKEW_MS) {
      const opened = this.open(account.accessCipher);
      if (opened.ok) return { ok: true, token: opened.plain };
    }
    if (!account.refreshCipher) return fail('公众号授权已失效，请重新授权绑定');
    const refresh = this.open(account.refreshCipher);
    if (!refresh.ok) return refresh;
    const component = await this.componentAccessToken(creds);
    if (!component.ok) return component;
    const refreshed = await this.postJson(`${API}/cgi-bin/component/api_authorizer_token?component_access_token=${encodeURIComponent(component.token)}`, {
      component_appid: creds.appId,
      authorizer_appid: account.authorizerAppId,
      authorizer_refresh_token: refresh.plain,
    });
    const accessToken = String(refreshed?.authorizer_access_token ?? '').trim();
    const nextRefresh = String(refreshed?.authorizer_refresh_token ?? '').trim() || refresh.plain;
    const expiresIn = Number(refreshed?.expires_in ?? 0);
    if (!accessToken) return fail(wechatFail(refreshed, '刷新公众号授权没有成功，请重新授权绑定') ?? '刷新公众号授权没有成功，请重新授权绑定');
    const sealedAccess = this.seal(accessToken);
    const sealedRefresh = this.seal(nextRefresh);
    if (!sealedAccess.ok) return sealedAccess;
    if (!sealedRefresh.ok) return sealedRefresh;
    await this.ports.upsertAccount({
      tenantId: account.tenantId,
      userId: '',
      authorizerAppId: account.authorizerAppId,
      nickname: account.nickname,
      avatarUrl: account.avatarUrl,
      accountType: account.accountType,
      accessCipher: sealedAccess.cipher,
      refreshCipher: sealedRefresh.cipher,
      expiresAt: this.ports.now() + Math.max(60, expiresIn) * 1000,
    });
    return { ok: true, token: accessToken };
  }

  private async legacyToken(): Promise<WechatPass<{ token: string }> | WechatFail> {
    const cached = await this.ports.redis.get(LEGACY_TOKEN_KEY);
    if (cached) return { ok: true, token: cached };
    const appId = String(this.ports.env.WECHAT_MP_APP_ID ?? '').trim();
    const secret = String(this.ports.env.WECHAT_MP_APP_SECRET ?? '').trim();
    if (!appId || !secret) return fail('需企业主体并完成公众号认证');
    let json: { access_token?: string; expires_in?: number; errcode?: number } = {};
    try {
      const response = await this.ports.fetchImpl(`${API}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(secret)}`);
      json = await response.json();
    } catch {
      return fail('微信接口暂时不可用，请稍后重试');
    }
    const token = String(json.access_token ?? '').trim();
    if (!token) return fail(wechatFail(json, '需企业主体并完成公众号认证') ?? '需企业主体并完成公众号认证');
    const ttl = Math.max(60, Math.min(Number(json.expires_in ?? 7200), 7200) - 120);
    await this.ports.redis.setex(LEGACY_TOKEN_KEY, ttl, token);
    return { ok: true, token };
  }

  private async componentAccessToken(creds: WechatOpenCredentials): Promise<WechatPass<{ token: string }> | WechatFail> {
    const cached = await this.ports.redis.get(COMPONENT_TOKEN_KEY);
    if (cached) return { ok: true, token: cached };
    const ticket = await this.readTicket();
    if (!ticket) return fail('还没有收到微信推送的验证票据。请确认生产环境已配置授权事件接收地址。');
    const json = await this.postJson(`${API}/cgi-bin/component/api_component_token`, {
      component_appid: creds.appId,
      component_appsecret: creds.secret,
      component_verify_ticket: ticket,
    });
    const token = String(json?.component_access_token ?? '').trim();
    if (!token) return fail(wechatFail(json, '换取第三方平台调用凭据没有成功，请稍后重试') ?? '换取第三方平台调用凭据没有成功，请稍后重试');
    const ttl = Math.max(60, Math.min(Number(json?.expires_in ?? 7200), 7200) - 120);
    await this.ports.redis.setex(COMPONENT_TOKEN_KEY, ttl, token);
    return { ok: true, token };
  }

  private async preAuthCode(creds: WechatOpenCredentials): Promise<WechatPass<{ code: string }> | WechatFail> {
    const cached = await this.ports.redis.get(PREAUTH_KEY);
    if (cached) return { ok: true, code: cached };
    const component = await this.componentAccessToken(creds);
    if (!component.ok) return component;
    const json = await this.postJson(`${API}/cgi-bin/component/api_create_preauthcode?component_access_token=${encodeURIComponent(component.token)}`, {
      component_appid: creds.appId,
    });
    const code = String(json?.pre_auth_code ?? '').trim();
    if (!code) return fail(wechatFail(json, '生成公众号授权码没有成功，请稍后重试') ?? '生成公众号授权码没有成功，请稍后重试');
    const ttl = Math.max(60, Math.min(Number(json?.expires_in ?? 1800), 1800) - 60);
    await this.ports.redis.setex(PREAUTH_KEY, ttl, code);
    return { ok: true, code };
  }

  private async consumeState(state: string, tenantId: string, userId: string): Promise<{ ok: true } | WechatFail> {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(state)) return fail('授权状态无效，请重新发起公众号授权');
    const key = STATE_PREFIX + state;
    const raw = await this.ports.redis.get(key);
    await this.ports.redis.del(key);
    if (!raw) return fail('授权状态已失效，请重新发起公众号授权');
    let parsed: { tenantId?: string; userId?: string; exp?: number };
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fail('授权状态无效，请重新发起公众号授权');
    }
    if (parsed.tenantId !== tenantId || parsed.userId !== userId || Number(parsed.exp ?? 0) < this.ports.now()) {
      return fail('授权状态与当前登录用户不一致，请重新发起公众号授权');
    }
    return { ok: true };
  }

  private async storeTicket(ticket: string): Promise<void> {
    await this.ports.redis.setex(TICKET_KEY, TICKET_TTL_SEC, ticket);
    const sealed = this.seal(ticket);
    if (!sealed.ok) return;
    try {
      await this.ports.saveTicketCipher(sealed.cipher);
    } catch {
      // 票据已在 Redis。数据库暂时写不进去时，下一次微信推送会再试。
    }
  }

  private async readTicket(): Promise<string | null> {
    const cached = await this.ports.redis.get(TICKET_KEY);
    if (cached) return cached;
    const cipher = await this.ports.loadTicketCipher();
    if (!cipher) return null;
    const opened = this.open(cipher);
    if (!opened.ok) return null;
    await this.ports.redis.setex(TICKET_KEY, TICKET_TTL_SEC, opened.plain);
    return opened.plain;
  }

  private seal(plain: string): { ok: true; cipher: string } | WechatFail {
    try {
      return { ok: true, cipher: encryptSecret(plain, String(this.ports.env.WEBHOOK_ENCRYPTION_KEY ?? '')) };
    } catch {
      return fail(WECHAT_TOKEN_KEY_MISSING);
    }
  }

  private open(cipher: string): { ok: true; plain: string } | WechatFail {
    try {
      return { ok: true, plain: decryptSecret(cipher, String(this.ports.env.WEBHOOK_ENCRYPTION_KEY ?? '')) };
    } catch {
      return fail('公众号授权无法读取，请重新授权绑定');
    }
  }

  private async postJson(url: string, body: unknown): Promise<any> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { errcode: -1 };
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.weixin.qq.com') return { errcode: -1 };
    try {
      const response = await this.ports.fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return await response.json();
    } catch {
      return { errcode: -1 };
    }
  }

  private async uploadMaterial(token: string, source: string, kind: 'cover' | 'body'): Promise<WechatPass<{ mediaId?: string; url?: string }> | WechatFail> {
    const loaded = await this.loadImage(source, kind === 'cover' ? IMAGE_COVER_MAX : IMAGE_CONTENT_MAX);
    if (!loaded.ok) return loaded;
    const endpoint = kind === 'cover' ? 'material/add_material?type=image' : 'media/uploadimg';
    const url = `${API}/cgi-bin/${endpoint}${endpoint.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
    const form = new FormData();
    const raw = loaded.bytes.buffer.slice(loaded.bytes.byteOffset, loaded.bytes.byteOffset + loaded.bytes.byteLength) as ArrayBuffer;
    form.append('media', new Blob([raw], { type: loaded.mime }), `image.${extensionFor(loaded.mime)}`);
    let json: { media_id?: string; url?: string; errcode?: number } = {};
    try {
      const response = await this.ports.fetchImpl(url, { method: 'POST', body: form });
      json = await response.json();
    } catch {
      return fail(kind === 'cover' ? '封面上传到公众号没有成功，请稍后重试' : '正文图片上传到公众号没有成功，请稍后重试');
    }
    const problem = wechatFail(json, kind === 'cover' ? '封面上传到公众号没有成功，请稍后重试' : '正文图片上传到公众号没有成功，请稍后重试');
    if (problem) return fail(problem);
    if (kind === 'cover') {
      const mediaId = String(json.media_id ?? '').trim();
      if (!mediaId) return fail('封面上传到公众号没有返回素材编号');
      return { ok: true, mediaId };
    }
    const uploaded = String(json.url ?? '').trim();
    if (!uploaded) return fail('正文图片上传到公众号没有返回地址');
    return { ok: true, url: uploaded };
  }

  private async rewriteImages(token: string, html: string): Promise<WechatPass<{ html: string }> | WechatFail> {
    const pattern = /(<img\b[^>]*\bsrc=["'])([^"']+)(["'])|(!\[[^\]]*\]\()(https?:\/\/[^)\s]+)(\))/gi;
    let next = '';
    let cursor = 0;
    for (const match of html.matchAll(pattern)) {
      const index = match.index ?? 0;
      next += html.slice(cursor, index);
      const original = match[2] || match[5] || '';
      if (/^https?:\/\/mmbiz\.qpic\.cn\//.test(original)) {
        next += match[0];
      } else {
        const uploaded = await this.uploadMaterial(token, original, 'body');
        if (!uploaded.ok || !uploaded.url) return uploaded.ok ? fail('正文图片上传到公众号没有返回地址') : uploaded;
        if (match[2]) next += `${match[1]}${uploaded.url}${match[3]}`;
        else next += `${match[4]}${uploaded.url}${match[6]}`;
      }
      cursor = index + match[0].length;
    }
    next += html.slice(cursor);
    return { ok: true, html: next };
  }

  private async loadImage(source: string, maxBytes: number): Promise<WechatPass<{ bytes: Uint8Array; mime: string }> | WechatFail> {
    const data = /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([a-z0-9+/=\s]+)$/i.exec(source.trim());
    if (data) {
      const bytes = Uint8Array.from(Buffer.from(data[2].replace(/\s/g, ''), 'base64'));
      if (!bytes.length || bytes.length > maxBytes) return fail('图片太大或为空，请更换后再试');
      return { ok: true, bytes, mime: data[1].toLowerCase().replace('jpg', 'jpeg') };
    }
    const url = assertPublicImageUrl(source);
    if (!(url instanceof URL)) return url;
    try {
      const response = await this.ports.fetchImpl(url.toString());
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length || bytes.length > maxBytes) return fail('图片太大或为空，请更换后再试');
      const mime = String(response.headers?.get?.('content-type') ?? 'image/jpeg').split(';')[0].trim().toLowerCase();
      if (!mime.startsWith('image/')) return fail('封面或正文图片不是图片文件');
      return { ok: true, bytes, mime };
    } catch {
      return fail('封面或正文图片下载没有成功，请稍后重试');
    }
  }

  private async remember(input: { tenantId: string; userId: string; contentId: string; accountId?: string | null; status: WechatTaskRecord['status']; mediaId?: string; publishId?: string; errorMessage?: string }): Promise<void> {
    try {
      await this.ports.recordTask({
        tenantId: input.tenantId,
        userId: input.userId,
        contentId: input.contentId,
        accountId: input.accountId ?? null,
        status: input.status,
        mediaId: input.mediaId,
        publishId: input.publishId,
        errorMessage: input.errorMessage,
      });
    } catch {
      // 微信侧已经完成的步骤不因本地记录失败而改口。
    }
  }
}
