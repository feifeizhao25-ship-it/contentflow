import { readFileSync } from 'fs';
import { join } from 'path';
import { decryptSecret } from '../developer/webhook-delivery';
import { WECHAT_OPEN_NOT_CONFIGURED } from './wechat-open.config';
import { decryptWechatMessage, encryptWechatMessage, extractEncrypt, wechatSha1 } from './wechat-open.crypto';
import { WechatOpenPlatform, realNamePublishBlock, type StoredWechatAccount, type WechatOpenPorts } from './wechat-open.platform';
import { WechatOpenService } from './wechat-open.service';
import { randomBytes } from 'crypto';

const ENCRYPTION_KEY = 'b'.repeat(64);
const APP_ID = 'wx-test-component';
const AUTHORIZER = 'wx-test-authorizer';
const SECRET = 'test-component-secret';
const VERIFY = 'test-verify-token';
const ACCESS = 'test-authorizer-access';
const REFRESH = 'test-authorizer-refresh';
const REDIRECT = 'https://app.example.cn/accounts/wechat-callback';

function fakeAesKey(): string {
  return randomBytes(32).toString('base64').replace(/=+$/, '');
}

function memoryRedis() {
  const data = new Map<string, string>();
  return {
    data,
    async get(key: string) { return data.has(key) ? data.get(key)! : null; },
    async setex(key: string, _seconds: number, value: string) { data.set(key, value); return 'OK'; },
    async del(key: string) { data.delete(key); return 1; },
  };
}

function openEnv(aes: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    WECHAT_OPEN_COMPONENT_APPID: APP_ID,
    WECHAT_OPEN_COMPONENT_SECRET: SECRET,
    WECHAT_OPEN_VERIFY_TOKEN: VERIFY,
    WECHAT_OPEN_ENCODING_AES_KEY: aes,
    WECHAT_OPEN_REDIRECT_URI: REDIRECT,
    WEBHOOK_ENCRYPTION_KEY: ENCRYPTION_KEY,
    ...extra,
  };
}

function ticketXml(ticket = 'test-verify-ticket') {
  return `<xml><AppId><![CDATA[${APP_ID}]]></AppId><InfoType><![CDATA[component_verify_ticket]]></InfoType><ComponentVerifyTicket><![CDATA[${ticket}]]></ComponentVerifyTicket></xml>`;
}

function harness(env: NodeJS.ProcessEnv, handlers: Record<string, (url: string, init?: RequestInit) => unknown> = {}) {
  const redis = memoryRedis();
  const accounts: StoredWechatAccount[] = [];
  const tasks: unknown[] = [];
  let ticketCipher: string | null = null;
  let serial = 1;
  const calls: string[] = [];
  const fetchImpl = jest.fn(async (url: unknown, init?: RequestInit) => {
    const target = String(url);
    calls.push(target);
    if (target.startsWith('http') && !target.startsWith('https://api.weixin.qq.com/') && !target.startsWith('https://cdn.example.com/')) {
      throw new Error(`意外的外呼 ${target}`);
    }
    const key = Object.keys(handlers).sort((a, b) => b.length - a.length).find((item) => target.includes(item));
    if (!key) throw new Error(`没有桩 ${target}`);
    const json = await handlers[key](target, init);
    const bytes = Uint8Array.from([137, 80, 78, 71]);
    return {
      ok: true,
      json: async () => json,
      arrayBuffer: async () => bytes.buffer,
      headers: { get: () => 'image/png' },
    };
  });
  const ports: WechatOpenPorts = {
    env,
    redis,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    now: () => 1_700_000_000_000,
    loadTicketCipher: async () => ticketCipher,
    saveTicketCipher: async (cipher) => { ticketCipher = cipher; },
    listAccounts: async (tenantId) => accounts.filter((row) => row.tenantId === tenantId && row.status !== 'deleted'),
    findAccount: async (tenantId, id) => accounts.find((row) => row.tenantId === tenantId && row.id === id) ?? null,
    findAccountByAppId: async (tenantId, appId) => accounts.find((row) => row.tenantId === tenantId && row.authorizerAppId === appId) ?? null,
    upsertAccount: async (input) => {
      const found = accounts.find((row) => row.tenantId === input.tenantId && row.authorizerAppId === input.authorizerAppId);
      if (found) {
        Object.assign(found, {
          nickname: input.nickname || found.nickname,
          avatarUrl: input.avatarUrl,
          accountType: input.accountType,
          accessCipher: input.accessCipher,
          refreshCipher: input.refreshCipher,
          expiresAt: input.expiresAt,
          authType: input.authType || found.authType,
          status: 'active',
        });
        return found;
      }
      const created: StoredWechatAccount = {
        id: `acc-${serial}`,
        tenantId: input.tenantId,
        authorizerAppId: input.authorizerAppId,
        nickname: input.nickname,
        avatarUrl: input.avatarUrl,
        accountType: input.accountType,
        status: 'active',
        accessCipher: input.accessCipher,
        refreshCipher: input.refreshCipher,
        expiresAt: input.expiresAt,
        authType: input.authType || 'wechat_open_oauth',
      };
      serial += 1;
      accounts.push(created);
      return created;
    },
    unbindAccount: async (tenantId, id) => {
      const row = accounts.find((item) => item.tenantId === tenantId && item.id === id);
      if (!row) return false;
      row.status = 'deleted';
      row.accessCipher = null;
      row.refreshCipher = null;
      row.expiresAt = null;
      return true;
    },
    findContent: async () => ({
      id: 'content-1',
      title: '书桌收纳',
      body: '先把常用物品放在顺手的位置。\n\n<img src="https://cdn.example.com/body.png" alt="配图">',
      bodyHtml: '',
      coverUrl: 'https://cdn.example.com/cover.png',
      status: 'approved',
      source: 'manual',
    }),
    recordTask: async (input) => { tasks.push(input); },
    assertCanBind: async () => ({ ok: true as const }),
    checkPublishQuota: async () => ({ ok: true as const }),
    recordPublish: async () => undefined,
    reviewContent: () => ({ ok: true as const }),
  };
  return {
    platform: new WechatOpenPlatform(ports),
    redis,
    accounts,
    tasks,
    calls,
    fetchImpl,
    ticket: () => ticketCipher,
  };
}

const wechatHandlers = {
  'api_component_token': () => ({ component_access_token: 'test-component-token', expires_in: 7200 }),
  'api_create_preauthcode': () => ({ pre_auth_code: 'test-pre-auth', expires_in: 1800 }),
  'api_query_auth': () => ({
    authorization_info: {
      authorizer_appid: AUTHORIZER,
      authorizer_access_token: ACCESS,
      authorizer_refresh_token: REFRESH,
      expires_in: 7200,
    },
  }),
  'api_get_authorizer_info': () => ({
    authorizer_info: { nick_name: '测试公众号', head_img: 'https://cdn.example.com/avatar.png', service_type_info: { id: 2 } },
  }),
  'api_authorizer_token': () => ({
    authorizer_access_token: 'test-authorizer-access-2',
    authorizer_refresh_token: 'test-authorizer-refresh-2',
    expires_in: 7200,
  }),
  'material/add_material': () => ({ media_id: 'test-thumb' }),
  'media/uploadimg': () => ({ url: 'https://mmbiz.qpic.cn/test-body' }),
  'draft/add': () => ({ media_id: 'test-draft-media' }),
  'freepublish/submit': () => ({ errcode: 0, publish_id: 'test-publish-id' }),
  'cdn.example.com': () => ({}),
  'cgi-bin/token': () => ({ access_token: 'test-legacy-token', expires_in: 7200 }),
};

async function pushTicket(platform: WechatOpenPlatform, aes: string, xml = ticketXml()) {
  const encrypt = encryptWechatMessage(xml, APP_ID, aes);
  const msgSignature = wechatSha1([VERIFY, '1700000000', 'nonce-test', encrypt]);
  return platform.receivePush({
    timestamp: '1700000000',
    nonce: 'nonce-test',
    msgSignature,
    raw: `<xml><Encrypt><![CDATA[${encrypt}]]></Encrypt></xml>`,
  });
}

describe('微信开放平台第三方平台', () => {
  const aes = fakeAesKey();

  it('票据验签、加解密往返，错误签名和错误应用会被拒绝', async () => {
    const plain = ticketXml();
    const encrypt = encryptWechatMessage(plain, APP_ID, aes);
    expect(decryptWechatMessage(encrypt, aes, APP_ID).message).toContain('test-verify-ticket');
    expect(() => decryptWechatMessage(encrypt, aes, 'wx-other-app')).toThrow('不匹配');
    const { platform, redis, ticket } = harness(openEnv(aes));
    const stored = await pushTicket(platform, aes);
    expect(stored).toEqual({ ok: true, stored: true });
    expect(redis.data.get('wechat:open:component_verify_ticket')).toBe('test-verify-ticket');
    expect(decryptSecret(ticket()!, ENCRYPTION_KEY)).toBe('test-verify-ticket');

    const bad = await platform.receivePush({
      timestamp: '1700000000',
      nonce: 'nonce-test',
      msgSignature: '0'.repeat(40),
      raw: `<xml><Encrypt><![CDATA[${encrypt}]]></Encrypt></xml>`,
    });
    expect(bad).toEqual({ ok: false, message: '微信消息验签失败' });
    const ignored = await pushTicket(platform, aes, `<xml><InfoType><![CDATA[unauthorized]]></InfoType></xml>`);
    expect(ignored).toEqual({ ok: true, stored: false });
    expect(redis.data.get('wechat:open:component_verify_ticket')).toBe('test-verify-ticket');
  });

  it('授权链接带 state，错用户和重放都会被拒绝，绑定结果不含令牌明文', async () => {
    const box = harness(openEnv(aes), wechatHandlers);
    await pushTicket(box.platform, aes);
    const first = await box.platform.createAuthUrl('tenant-1', 'user-1');
    const second = await box.platform.createAuthUrl('tenant-1', 'user-1');
    expect(first.ok && first.authUrl).toBeTruthy();
    const page = new URL(first.authUrl!);
    expect(page.origin + page.pathname).toBe('https://mp.weixin.qq.com/cgi-bin/componentloginpage');
    expect(page.searchParams.get('component_appid')).toBe(APP_ID);
    expect(page.searchParams.get('pre_auth_code')).toBe('test-pre-auth');
    expect(page.searchParams.get('auth_type')).toBe('1');
    const state = page.searchParams.get('state')!;
    expect(new URL(page.searchParams.get('redirect_uri')!).searchParams.get('state')).toBe(state);
    expect(first.authUrl).not.toContain(SECRET);
    expect(box.calls.filter((url) => url.includes('api_component_token'))).toHaveLength(1);
    expect(box.calls.filter((url) => url.includes('api_create_preauthcode'))).toHaveLength(1);
    expect(second.authUrl).toContain('test-pre-auth');

    const mismatch = await box.platform.bindAccount('tenant-1', 'user-2', 'test-auth-code', state);
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.message).toContain('不一致');
    const replay = await box.platform.bindAccount('tenant-1', 'user-1', 'test-auth-code', state);
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.message).toContain('失效');

    const again = await box.platform.createAuthUrl('tenant-1', 'user-1');
    const nextState = new URL(again.authUrl!).searchParams.get('state')!;
    const bound = await box.platform.bindAccount('tenant-1', 'user-1', 'test-auth-code', nextState);
    expect(bound.ok).toBe(true);
    if (bound.ok) {
      expect(bound.account).toMatchObject({ nickname: '测试公众号', avatarUrl: 'https://cdn.example.com/avatar.png', accountType: '服务号', authorizerAppId: AUTHORIZER });
      expect(JSON.stringify(bound.account)).not.toContain(ACCESS);
      expect(JSON.stringify(bound.account)).not.toContain(REFRESH);
      expect(JSON.stringify(bound.account)).not.toContain(SECRET);
    }
    expect(box.accounts[0].accessCipher).not.toContain(ACCESS);
    expect(decryptSecret(box.accounts[0].accessCipher!, ENCRYPTION_KEY)).toBe(ACCESS);
    expect(decryptSecret(box.accounts[0].refreshCipher!, ENCRYPTION_KEY)).toBe(REFRESH);
  });

  it('过期的 authorizer_access_token 会刷新后再保存草稿，确认后才 freepublish', async () => {
    const box = harness(openEnv(aes), wechatHandlers);
    await pushTicket(box.platform, aes);
    const url = await box.platform.createAuthUrl('tenant-1', 'user-1');
    const state = new URL(url.authUrl!).searchParams.get('state')!;
    await box.platform.bindAccount('tenant-1', 'user-1', 'test-auth-code', state);
    box.accounts[0].expiresAt = 1;
    box.calls.length = 0;
    const drafted = await box.platform.saveDraft({ tenantId: 'tenant-1', userId: 'user-1', contentId: 'content-1', accountId: box.accounts[0].id });
    expect(drafted).toMatchObject({ ok: true, status: 'draft', mediaId: 'test-draft-media', message: '已保存到公众号草稿箱' });
    expect(box.calls.some((url) => url.includes('api_authorizer_token'))).toBe(true);
    expect(box.calls.some((url) => url.includes('material/add_material'))).toBe(true);
    expect(box.calls.some((url) => url.includes('media/uploadimg'))).toBe(true);
    expect(box.calls.some((url) => url.includes('draft/add'))).toBe(true);
    expect(box.calls.some((url) => url.includes('freepublish/submit'))).toBe(false);
    const draftCall = box.fetchImpl.mock.calls.find((call) => String(call[0]).includes('draft/add'));
    const draftBody = JSON.parse(String(draftCall?.[1]?.body));
    expect(draftBody.articles[0].thumb_media_id).toBe('test-thumb');
    expect(draftBody.articles[0].content).toContain('https://mmbiz.qpic.cn/test-body');
    expect(draftBody.articles[0].content).not.toContain('cdn.example.com/body.png');
    expect(String(draftCall?.[0])).toContain('test-authorizer-access-2');
    expect(decryptSecret(box.accounts[0].accessCipher!, ENCRYPTION_KEY)).toBe('test-authorizer-access-2');
    expect(JSON.stringify(drafted)).not.toContain(SECRET);
    expect(JSON.stringify(drafted)).not.toContain('test-authorizer-refresh-2');

    const unconfirmed = await box.platform.confirmPublish({ tenantId: 'tenant-1', userId: 'user-1', contentId: 'content-1', accountId: box.accounts[0].id, mediaId: 'test-draft-media', confirmed: false });
    expect(unconfirmed).toEqual({ ok: false, message: '请先确认后再发布到公众号' });
    const before = box.calls.filter((url) => url.includes('freepublish/submit')).length;
    const published = await box.platform.confirmPublish({ tenantId: 'tenant-1', userId: 'user-1', contentId: 'content-1', accountId: box.accounts[0].id, mediaId: 'test-draft-media', confirmed: true });
    expect(published).toMatchObject({ ok: true, status: 'published', publishId: 'test-publish-id', mediaId: 'test-draft-media' });
    expect(box.calls.filter((url) => url.includes('freepublish/submit')).length).toBe(before + 1);
    const removed = await box.platform.unbindAccount('tenant-1', box.accounts[0].id);
    expect(removed).toEqual({ ok: true, unbound: true });
    expect(box.accounts[0].accessCipher).toBeNull();
    expect(box.accounts[0].refreshCipher).toBeNull();
    expect(box.accounts[0].status).toBe('deleted');
  });

  it('没配第三方平台凭证时返回中文说明，不请求微信；单号配置仍可走草稿', async () => {
    const empty = harness({});
    const status = await empty.platform.connectionStatus('tenant-1');
    expect(status.message).toContain(WECHAT_OPEN_NOT_CONFIGURED);
    expect(status.message).toContain('不能发布到公众号');
    const auth = await empty.platform.createAuthUrl('tenant-1', 'user-1');
    expect(auth).toMatchObject({ ok: true, configured: false, authUrl: null });
    if (auth.ok) expect(auth.message).toContain('生产环境');
    const drafted = await empty.platform.saveDraft({ tenantId: 'tenant-1', userId: 'user-1', contentId: 'content-1', accountId: 'acc-missing' });
    expect(drafted.ok).toBe(false);
    if (!drafted.ok) expect(drafted.message).toContain('尚未配置');
    expect(empty.fetchImpl).not.toHaveBeenCalled();
    const pushed = await empty.platform.receivePush({ timestamp: '1', nonce: '2', msgSignature: '3', raw: '<xml></xml>' });
    expect(pushed.ok).toBe(false);
    if (!pushed.ok) expect(pushed.message).toContain('尚未配置');

    const legacy = harness({
      WECHAT_MP_APP_ID: 'wx-test-mp',
      WECHAT_MP_APP_SECRET: 'test-mp-secret',
    }, wechatHandlers);
    const legacyDraft = await legacy.platform.saveDraft({ tenantId: 'tenant-1', userId: 'user-1', contentId: 'content-1' });
    expect(legacyDraft).toMatchObject({ ok: true, mediaId: 'test-draft-media', accountId: null });
    expect(legacy.calls.some((url) => url.includes('grant_type=client_credential'))).toBe(true);
    expect(legacy.calls.some((url) => url.includes('freepublish/submit'))).toBe(false);
    expect(JSON.stringify(legacyDraft)).not.toContain('test-mp-secret');
    const legacyPublish = await legacy.platform.confirmPublish({
      tenantId: 'tenant-1', userId: 'user-1', contentId: 'content-1', mediaId: 'test-draft-media', confirmed: true,
    });
    expect(legacyPublish).toMatchObject({ ok: true, publishId: 'test-publish-id' });
  });

  it('缺少加密密钥时不把授权令牌明文写入绑定记录', async () => {
    const env = openEnv(aes);
    delete env.WEBHOOK_ENCRYPTION_KEY;
    const box = harness(env, wechatHandlers);
    await pushTicket(box.platform, aes);
    expect(box.ticket()).toBeNull();
    const url = await box.platform.createAuthUrl('tenant-1', 'user-1');
    const state = new URL(url.authUrl!).searchParams.get('state')!;
    const bound = await box.platform.bindAccount('tenant-1', 'user-1', 'test-auth-code', state);
    expect(bound.ok).toBe(false);
    if (!bound.ok) expect(bound.message).toContain('令牌加密密钥未配置');
    expect(box.accounts).toHaveLength(0);
  });

  it('实名开关打开时，未验证手机号或未实名不能发布', () => {
    expect(realNamePublishBlock({ status: 'active', phone_verified: true, real_name_verified: true }, false)).toBeNull();
    expect(realNamePublishBlock(null, true)).toContain('注销');
    expect(realNamePublishBlock({ status: 'active', phone_verified: false, real_name_verified: false }, true)).toContain('手机号');
    expect(realNamePublishBlock({ status: 'active', phone_verified: true, real_name_verified: false }, true)).toContain('实名');
  });

  it('开发者凭证校验成功后加密保存，响应不含明文密钥', async () => {
    const box = harness({ WEBHOOK_ENCRYPTION_KEY: ENCRYPTION_KEY }, {
      'cgi-bin/token': () => ({ access_token: 'cred-token', expires_in: 7200 }),
    });
    const bound = await box.platform.bindCredentials('tenant-1', 'user-1', 'wx12345678abcd', 'secret-value-not-for-echo', '测试号');
    expect(bound.ok).toBe(true);
    if (bound.ok) {
      expect(bound.account.authorizerAppId).toBe('wx12345678abcd');
      expect(bound.account.bindMethod).toBe('开发者凭证');
      expect(JSON.stringify(bound)).not.toContain('secret-value-not-for-echo');
    }
    expect(box.accounts[0].accessCipher).toBeTruthy();
    expect(box.accounts[0].accessCipher).not.toContain('secret-value-not-for-echo');
    expect(decryptSecret(box.accounts[0].accessCipher!, ENCRYPTION_KEY)).toBe('secret-value-not-for-echo');
  });

  it('服务可以装配，授权事件入口读取原始报文，并挂上 $APPID$ 子路径', () => {
    expect(WechatOpenService.name).toBe('WechatOpenService');
    const src = readFileSync(join(__dirname, 'wechat-open.event.controller.ts'), 'utf8');
    expect(src).toContain('rawBody');
    expect(src).toContain("send(result.reply || '')");
    expect(src).toContain("@Get('event/:appid')");
    expect(src).toContain("@Post('event/:appid')");
  });

  it('Encrypt 既可以从 XML 文本取出，也可以从 JSON 对象取出', () => {
    const xml = '<xml><Encrypt><![CDATA[cipher-text]]></Encrypt></xml>';
    expect(extractEncrypt('', xml)).toBe('cipher-text');
    expect(extractEncrypt(xml, {})).toBe('cipher-text');
    expect(extractEncrypt('', { Encrypt: 'cipher-text' })).toBe('cipher-text');
    expect(extractEncrypt('', { xml: { Encrypt: 'cipher-text' } })).toBe('cipher-text');
  });

  it('全网发布文本消息回加密 callback，QUERY_AUTH_CODE 先回空串再走客服接口', async () => {
    const box = harness(openEnv(aes), {
      ...wechatHandlers,
      'message/custom/send': () => ({ errcode: 0 }),
    });
    await pushTicket(box.platform, aes);
    const textXml = `<xml><ToUserName><![CDATA[gh_test]]></ToUserName><FromUserName><![CDATA[ofan_test]]></FromUserName><CreateTime>1700000000</CreateTime><MsgType><![CDATA[text]]></MsgType><Content><![CDATA[TESTCOMPONENT_MSG_TYPE_TEXT]]></Content></xml>`;
    const textEncrypt = encryptWechatMessage(textXml, APP_ID, aes);
    const textPush = await box.platform.receiveCallback({
      timestamp: '1700000000',
      nonce: 'nonce-text',
      msgSignature: wechatSha1([VERIFY, '1700000000', 'nonce-text', textEncrypt]),
      raw: `<xml><Encrypt><![CDATA[${textEncrypt}]]></Encrypt></xml>`,
    });
    expect(textPush.ok).toBe(true);
    if (textPush.ok) {
      expect(textPush.xml).toBe(true);
      const replyEncrypt = extractEncrypt(textPush.reply, '');
      expect(decryptWechatMessage(replyEncrypt, aes, APP_ID).message).toContain('TESTCOMPONENT_MSG_TYPE_TEXT_callback');
    }

    const queryXml = `<xml><ToUserName><![CDATA[gh_test]]></ToUserName><FromUserName><![CDATA[ofan_test]]></FromUserName><CreateTime>1700000000</CreateTime><MsgType><![CDATA[text]]></MsgType><Content><![CDATA[QUERY_AUTH_CODE:query-auth-from-wechat]]></Content></xml>`;
    const queryEncrypt = encryptWechatMessage(queryXml, APP_ID, aes);
    const queryPush = await box.platform.receiveCallback({
      timestamp: '1700000000',
      nonce: 'nonce-query',
      msgSignature: wechatSha1([VERIFY, '1700000000', 'nonce-query', queryEncrypt]),
      raw: `<xml><Encrypt><![CDATA[${queryEncrypt}]]></Encrypt></xml>`,
    });
    expect(queryPush).toMatchObject({ ok: true, reply: '' });
    if (queryPush.ok && queryPush.followUp) await queryPush.followUp();
    const custom = box.fetchImpl.mock.calls.find((call) => String(call[0]).includes('message/custom/send'));
    expect(custom).toBeTruthy();
    expect(JSON.parse(String(custom?.[1]?.body))).toMatchObject({
      touser: 'ofan_test',
      msgtype: 'text',
      text: { content: 'query-auth-from-wechat_from_api' },
    });
  });
});
