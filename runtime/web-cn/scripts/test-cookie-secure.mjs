/**
 * 登录 cookie 的 Secure 标志：生产环境按请求协议决定，HTTP 预览不能带 Secure。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-transform-types scripts/test-cookie-secure.mjs
 *
 * 备案前的 HTTP 部署如果仍写 Secure，Chrome 会丢掉 ff_token / ff_refresh_token，
 * 已登录页面被送回 /login。HTTPS 部署必须继续带 Secure。
 */
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server.js';

process.env.API_INTERNAL_URL = 'http://api.test:4000';
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}

const originalNodeEnv = process.env.NODE_ENV;
const originalCookieSecure = process.env.COOKIE_SECURE;

function restoreEnv() {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalCookieSecure === undefined) delete process.env.COOKIE_SECURE;
  else process.env.COOKIE_SECURE = originalCookieSecure;
}

async function withEnv(env, fn) {
  if ('NODE_ENV' in env) process.env.NODE_ENV = env.NODE_ENV;
  if ('COOKIE_SECURE' in env) {
    if (env.COOKIE_SECURE === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = env.COOKIE_SECURE;
  } else {
    delete process.env.COOKIE_SECURE;
  }
  try { return await fn(); } finally { restoreEnv(); }
}

const req = (url, headers = {}) => new NextRequest(url, { method: 'POST', headers });
const cookieHasSecure = (line) => /(?:^|;\s*)Secure(?:;|$)/i.test(line);

const { isSecureCookieRequest, proxyAuth } = await import('../src/app/api/_lib/auth-proxy.ts');
const logout = await import('../src/app/api/auth/logout/route.ts');

console.log('Cookie Secure tests');

await check('NODE_ENV=production + x-forwarded-proto: http => secure: false', async () => {
  await withEnv({ NODE_ENV: 'production' }, () => {
    assert.equal(isSecureCookieRequest(req('http://w/api/auth/login', { 'x-forwarded-proto': 'http' })), false);
  });
});

await check('NODE_ENV=production + http:// URL => secure: false', async () => {
  await withEnv({ NODE_ENV: 'production' }, () => {
    assert.equal(isSecureCookieRequest(req('http://w/api/auth/login')), false);
  });
});

await check('NODE_ENV=production + x-forwarded-proto: https => secure: true', async () => {
  await withEnv({ NODE_ENV: 'production' }, () => {
    assert.equal(isSecureCookieRequest(req('http://w/api/auth/login', { 'x-forwarded-proto': 'https' })), true);
  });
});

await check('NODE_ENV=production + https:// URL => secure: true', async () => {
  await withEnv({ NODE_ENV: 'production' }, () => {
    assert.equal(isSecureCookieRequest(req('https://w/api/auth/login')), true);
  });
});

await check('x-forwarded-proto uses the first comma-separated value, trimmed and lowercased', async () => {
  await withEnv({ NODE_ENV: 'production' }, () => {
    assert.equal(isSecureCookieRequest(req('http://w/api/auth/login', { 'x-forwarded-proto': ' HTTPS, http' })), true);
    assert.equal(isSecureCookieRequest(req('https://w/api/auth/login', { 'x-forwarded-proto': 'http, https' })), false);
  });
});

await check('COOKIE_SECURE=true forces Secure even on HTTP', async () => {
  await withEnv({ NODE_ENV: 'production', COOKIE_SECURE: 'true' }, () => {
    assert.equal(isSecureCookieRequest(req('http://w/api/auth/login', { 'x-forwarded-proto': 'http' })), true);
  });
  await withEnv({ NODE_ENV: 'development', COOKIE_SECURE: 'true' }, () => {
    assert.equal(isSecureCookieRequest(req('http://w/api/auth/login')), true);
  });
});

await check('COOKIE_SECURE=false disables Secure even on HTTPS production', async () => {
  await withEnv({ NODE_ENV: 'production', COOKIE_SECURE: 'false' }, () => {
    assert.equal(isSecureCookieRequest(req('https://w/api/auth/login', { 'x-forwarded-proto': 'https' })), false);
  });
});

await check('non-production HTTP/HTTPS requests stay insecure unless COOKIE_SECURE=true', async () => {
  await withEnv({ NODE_ENV: 'development' }, () => {
    assert.equal(isSecureCookieRequest(req('https://w/api/auth/login', { 'x-forwarded-proto': 'https' })), false);
  });
});

const AUTH = { user: { id: 'u1' }, token: 'access-token', refreshToken: 'refresh-token' };
globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: AUTH }), {
  status: 200,
  headers: { 'content-type': 'application/json' },
});

await check('login cookies omit Secure on production HTTP and include it on production HTTPS', async () => {
  await withEnv({ NODE_ENV: 'production' }, async () => {
    const httpRes = await proxyAuth(req('http://w/api/auth/login', { 'content-type': 'application/json', 'x-forwarded-proto': 'http' }), '/api/v1/auth/login');
    const httpCookies = httpRes.headers.getSetCookie();
    assert.equal(httpCookies.length, 2);
    for (const line of httpCookies) assert.equal(cookieHasSecure(line), false, line);

    const httpsRes = await proxyAuth(req('https://w/api/auth/login', { 'content-type': 'application/json', 'x-forwarded-proto': 'https' }), '/api/v1/auth/login');
    const httpsCookies = httpsRes.headers.getSetCookie();
    assert.equal(httpsCookies.length, 2);
    for (const line of httpsCookies) assert.equal(cookieHasSecure(line), true, line);
  });
});

await check('logout clears cookies with the same Secure flag as login', async () => {
  await withEnv({ NODE_ENV: 'production' }, async () => {
    const httpRes = await logout.POST(req('http://w/api/auth/logout', { 'x-forwarded-proto': 'http' }));
    for (const line of httpRes.headers.getSetCookie()) assert.equal(cookieHasSecure(line), false, line);

    const httpsRes = await logout.POST(req('https://w/api/auth/logout', { 'x-forwarded-proto': 'https' }));
    for (const line of httpsRes.headers.getSetCookie()) assert.equal(cookieHasSecure(line), true, line);
  });
});

restoreEnv();
if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log('All cookie Secure tests passed');
