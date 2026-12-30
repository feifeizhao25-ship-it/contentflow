/**
 * 微信开放平台回调的 HTTP 层：与 main.ts 相同的 bodyParser: false + XML 文本解析。
 * 覆盖加密 XML（text/xml 与 application/xml; charset=utf-8）、JSON 兼容体、
 * 错误签名，以及 /$APPID$ 子路径。
 */
import { randomBytes } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp, configureHttpBodyParser } from '../../bootstrap';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../tenant/tenant.service';
import { decryptSecret } from '../developer/webhook-delivery';
import { encryptWechatMessage, wechatSha1 } from './wechat-open.crypto';
import { WechatOpenEventController } from './wechat-open.event.controller';
import { WechatOpenService } from './wechat-open.service';

const ENCRYPTION_KEY = 'b'.repeat(64);
const APP_ID = 'wx-test-component';
const SECRET = 'test-component-secret';
const VERIFY = 'test-verify-token';
const REDIRECT = 'https://app.example.cn/accounts/wechat-callback';
const TICKET = 'http-verify-ticket';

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

describe('微信开放平台回调（HTTP 层）', () => {
  let app: INestApplication;
  const aes = fakeAesKey();
  const redis = memoryRedis();
  let ticketCipher: string | null = null;
  const env = { ...process.env };

  const prisma = {
    wechatOpenComponentTicket: {
      findUnique: async () => (ticketCipher ? { id: 'default', verify_ticket_encrypted: ticketCipher } : null),
      upsert: async ({ create, update }: { create: { verify_ticket_encrypted: string }; update: { verify_ticket_encrypted: string } }) => {
        ticketCipher = update?.verify_ticket_encrypted ?? create.verify_ticket_encrypted;
        return { id: 'default', verify_ticket_encrypted: ticketCipher };
      },
    },
  };

  beforeEach(async () => {
    ticketCipher = null;
    redis.data.clear();
    Object.assign(process.env, {
      WECHAT_OPEN_COMPONENT_APPID: APP_ID,
      WECHAT_OPEN_COMPONENT_SECRET: SECRET,
      WECHAT_OPEN_VERIFY_TOKEN: VERIFY,
      WECHAT_OPEN_ENCODING_AES_KEY: aes,
      WECHAT_OPEN_REDIRECT_URI: REDIRECT,
      WEBHOOK_ENCRYPTION_KEY: ENCRYPTION_KEY,
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [WechatOpenEventController],
      providers: [
        WechatOpenService,
        { provide: PrismaService, useValue: prisma },
        { provide: TenantService, useValue: {} },
        { provide: 'REDIS_CLIENT', useValue: redis },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, bodyParser: false });
    configureHttpBodyParser(app);
    configureApp(app, []);
    await app.init();
  });

  afterEach(async () => {
    if (app) await app.close();
    process.env = { ...env };
  });

  function encryptedTicket(ticket = TICKET) {
    const plain = `<xml><AppId><![CDATA[${APP_ID}]]></AppId><InfoType><![CDATA[component_verify_ticket]]></InfoType><ComponentVerifyTicket><![CDATA[${ticket}]]></ComponentVerifyTicket></xml>`;
    const encrypt = encryptWechatMessage(plain, APP_ID, aes);
    const timestamp = '1700000000';
    const nonce = 'nonce-http';
    const msgSignature = wechatSha1([VERIFY, timestamp, nonce, encrypt]);
    const xml = `<xml><AppId><![CDATA[${APP_ID}]]></AppId><Encrypt><![CDATA[${encrypt}]]></Encrypt></xml>`;
    return { xml, encrypt, timestamp, nonce, msgSignature };
  }

  async function expectTicketSaved() {
    expect(redis.data.get('wechat:open:component_verify_ticket')).toBe(TICKET);
    expect(ticketCipher).toBeTruthy();
    expect(decryptSecret(ticketCipher!, ENCRYPTION_KEY)).toBe(TICKET);
  }

  const paths = [
    '/api/v1/wechat-open/component/event',
    '/api/v1/wechat-open/component/event/wx_test_appid',
  ];

  it.each(paths)('%s 接收 text/xml 加密票据并返回 success', async (path) => {
    const payload = encryptedTicket();
    const res = await request(app.getHttpServer())
      .post(`${path}?timestamp=${payload.timestamp}&nonce=${payload.nonce}&msg_signature=${payload.msgSignature}`)
      .set('Content-Type', 'text/xml')
      .send(payload.xml);
    expect(res.status).toBe(200);
    expect(res.text).toBe('success');
    await expectTicketSaved();
  });

  it.each(paths)('%s 接收 application/xml; charset=utf-8 加密票据并返回 success', async (path) => {
    const payload = encryptedTicket();
    const res = await request(app.getHttpServer())
      .post(`${path}?timestamp=${payload.timestamp}&nonce=${payload.nonce}&msg_signature=${payload.msgSignature}`)
      .set('Content-Type', 'application/xml; charset=utf-8')
      .send(payload.xml);
    expect(res.status).toBe(200);
    expect(res.text).toBe('success');
    await expectTicketSaved();
  });

  it.each(paths)('%s 错误签名返回 400，不落票据', async (path) => {
    const payload = encryptedTicket();
    const res = await request(app.getHttpServer())
      .post(`${path}?timestamp=${payload.timestamp}&nonce=${payload.nonce}&msg_signature=${'0'.repeat(40)}`)
      .set('Content-Type', 'text/xml')
      .send(payload.xml);
    expect(res.status).toBe(400);
    expect(res.text).toContain('验签失败');
    expect(ticketCipher).toBeNull();
    expect(redis.data.get('wechat:open:component_verify_ticket')).toBeUndefined();
  });

  it.each(paths)('%s 仍接受 JSON 兼容体里的 Encrypt', async (path) => {
    const payload = encryptedTicket();
    const res = await request(app.getHttpServer())
      .post(`${path}?timestamp=${payload.timestamp}&nonce=${payload.nonce}&msg_signature=${payload.msgSignature}`)
      .set('Content-Type', 'application/json')
      .send({ Encrypt: payload.encrypt });
    expect(res.status).toBe(200);
    expect(res.text).toBe('success');
    await expectTicketSaved();
  });

  it('消息与事件 URL 的 GET 校验在 $APPID$ 子路径上原样回 echostr', async () => {
    const timestamp = '1700000000';
    const nonce = 'nonce-echo';
    const echostr = 'plain-echo-token';
    const signature = wechatSha1([VERIFY, timestamp, nonce]);
    const res = await request(app.getHttpServer())
      .get(`/api/v1/wechat-open/component/event/wx_test_appid?timestamp=${timestamp}&nonce=${nonce}&echostr=${echostr}&signature=${signature}`);
    expect(res.status).toBe(200);
    expect(res.text).toBe(echostr);
  });

  it('非法 AppID 子路径返回 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/wechat-open/component/event/wx..bad?timestamp=1&nonce=2&msg_signature=3')
      .set('Content-Type', 'text/xml')
      .send('<xml></xml>');
    expect(res.status).toBe(400);
    expect(res.text).toContain('应用编号不正确');
  });

  it('configureHttpBodyParser 注册了 XML 文本解析，且仍保留 JSON 与 urlencoded', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../bootstrap.ts'), 'utf8');
    expect(src).toContain("useBodyParser('json'");
    expect(src).toContain("useBodyParser('urlencoded'");
    expect(src).toContain("useBodyParser('text'");
    expect(src).toContain('text/xml');
    expect(src).toContain('application/xml');
  });
});
