/**
 * 会员页下单：原来「申请开通」无论是否登录一律跳登录页，登录回来还是这个按钮，
 * payment-service 整个是桩——没有任何路径能付款。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-checkout.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PaymentError,
  checkoutAction,
  createCheckoutOrder,
  fetchUpgradeQuotes,
  reconcileCheckoutOrder,
  isActivated,
  detectAlipayPayScene,
  fetchPaymentStatus,
  isAlipayReturn,
  newIdempotencyKey,
  planCardState,
  checkoutModalTitle,
  upgradePriceCopy,
  waitForActivation,
} from '../src/lib/payment-service.ts';
import { safeRedirectTarget } from '../src/lib/safe-redirect.ts';
import { isUuidV4, randomUuid } from '../src/lib/random-uuid.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log(`  PASS ${name}`); } catch (e) { failures++; console.error(`  FAIL ${name}: ${e.message}`); }
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

console.log('Checkout tests');

await check('order is created by the backend with an idempotency key and no client-side amount', async () => {
  const calls = [];
  const order = await createCheckoutOrder(
    { planId: 'pro', billingCycle: 'monthly', paymentMethod: 'wechat' },
    'cf-web-12345678',
    async (url, init) => {
      calls.push({ url, init });
      return json(201, { success: true, data: { order_no: 'CF1', amount: '99', paymentUrl: 'weixin://wxpay/bizpayurl?pr=abc' } });
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/v1/billing/orders');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['idempotency-key'], 'cf-web-12345678');
  assert.deepEqual(JSON.parse(calls[0].init.body), { planId: 'pro', billingCycle: 'monthly', paymentMethod: 'wechat' });
  assert.deepEqual(order, {
    orderNo: 'CF1', amount: 99, originalAmount: 99, creditAmount: 0, isUpgrade: false, remainingDays: 0,
    paymentMethod: 'wechat', paymentUrl: 'weixin://wxpay/bizpayurl?pr=abc',
  });
});

await check('alipay checkout sends payScene and never sends an amount', async () => {
  const calls = [];
  await createCheckoutOrder(
    { planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay', payScene: 'wap' },
    'cf-web-alipay-1',
    async (url, init) => {
      calls.push({ url, init });
      return json(201, { success: true, data: { order_no: 'CF2', amount: '40', paymentUrl: 'https://openapi.alipay.com/gateway.do?x=1' } });
    },
  );
  assert.deepEqual(JSON.parse(calls[0].init.body), { planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay', payScene: 'wap' });
});

await check('upgrade quotes come from the backend and the modal copy shows the credit', async () => {
  const quotes = await fetchUpgradeQuotes('monthly', async (url) => {
    assert.equal(url, '/api/v1/billing/upgrade-quotes?billingCycle=monthly');
    return json(200, { data: { quotes: [{
      planId: 'pro', billingCycle: 'monthly', originalAmount: 99, creditAmount: 59,
      payableAmount: 40, isUpgrade: true, remainingDays: 30,
    }] } });
  });
  assert.equal(quotes[0].payableAmount, 40);
  assert.equal(
    upgradePriceCopy(quotes[0]),
    '升级补差价：原价 ¥99.00，抵扣当前套餐剩余 ¥59.00，本次实付 ¥40.00',
  );
});

await check('reconciliation sends only the order number and preserves backend refusal', async () => {
  const status = await reconcileCheckoutOrder('CF1', async (url, init) => {
    assert.equal(url, '/api/v1/billing/orders/reconcile');
    assert.deepEqual(JSON.parse(init.body), { orderNo: 'CF1' });
    return json(200, { data: { status: 'paid' } });
  });
  assert.equal(status, 'paid');
  await assert.rejects(reconcileCheckoutOrder('CF1', async () => json(503, { message: '暂未确认' })), /暂未确认/);
});

await check('backend refusal (merchant not configured) is shown as-is, not as success', async () => {
  await assert.rejects(
    createCheckoutOrder({ planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay' }, 'k-12345678',
      async () => json(503, { success: false, message: 'alipay 商户资料尚未配置，未创建订单' })),
    (e) => e instanceof PaymentError && e.status === 503 && e.message.includes('商户资料尚未配置'),
  );
});

await check('non-manager gets an understandable reason', async () => {
  await assert.rejects(
    createCheckoutOrder({ planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay' }, 'k-12345678',
      async () => new Response('', { status: 403 })),
    (e) => e.status === 403 && e.message.includes('所有者或管理员'),
  );
});

await check('idempotency key fits backend limits (8–128)', () => {
  const key = newIdempotencyKey();
  assert.ok(key.length >= 8 && key.length <= 128);
  assert.match(key, /^cf-web-/);
  assert.notEqual(key, newIdempotencyKey());
});

await check('idempotency key still works when crypto.randomUUID is missing (HTTP preview)', () => {
  const cryptoObj = globalThis.crypto;
  const original = cryptoObj.randomUUID;
  try {
    Object.defineProperty(cryptoObj, 'randomUUID', { configurable: true, value: undefined });
    const key = newIdempotencyKey();
    assert.match(key, /^cf-web-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.ok(key.length >= 8 && key.length <= 128);
    assert.equal(isUuidV4(key.slice('cf-web-'.length)), true);
    assert.notEqual(key, newIdempotencyKey());
  } finally {
    Object.defineProperty(cryptoObj, 'randomUUID', { configurable: true, value: original });
  }
});

await check('UUID helper falls back to timestamp/random when crypto is unavailable', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
    const value = randomUuid();
    assert.equal(isUuidV4(value), true);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else delete globalThis.crypto;
  }
});

await check('alipay redirects only to https cashier; wechat renders weixin:// as QR', () => {
  assert.deepEqual(checkoutAction({ orderNo: 'a', amount: 1, paymentMethod: 'alipay', paymentUrl: 'https://openapi.alipay.com/gateway.do?x=1' }),
    { kind: 'redirect', url: 'https://openapi.alipay.com/gateway.do?x=1' });
  assert.throws(() => checkoutAction({ orderNo: 'a', amount: 1, paymentMethod: 'alipay', paymentUrl: 'javascript:alert(1)' }));
  assert.throws(() => checkoutAction({ orderNo: 'a', amount: 1, paymentMethod: 'alipay', paymentUrl: 'http://openapi.alipay.com/' }));
  assert.deepEqual(checkoutAction({ orderNo: 'a', amount: 1, paymentMethod: 'wechat', paymentUrl: 'weixin://wxpay/bizpayurl?pr=x' }),
    { kind: 'qrcode', value: 'weixin://wxpay/bizpayurl?pr=x' });
  assert.throws(() => checkoutAction({ orderNo: 'a', amount: 1, paymentMethod: 'wechat', paymentUrl: 'https://evil.example/' }));
  assert.deepEqual(checkoutAction({ orderNo: 'a', amount: 1, paymentMethod: 'wechat', paymentUrl: null }), { kind: 'duplicate' });
});

await check('activation = plan becomes the purchased one, or renewal date moves forward', () => {
  assert.equal(isActivated({ plan: 'free', renewalDate: null }, { plan: 'pro', renewalDate: '2026-10-21' }, 'pro'), true);
  assert.equal(isActivated({ plan: 'free', renewalDate: null }, { plan: 'free', renewalDate: null }, 'pro'), false);
  assert.equal(isActivated({ plan: 'pro', renewalDate: '2026-10-01' }, { plan: 'pro', renewalDate: '2026-10-01' }, 'pro'), false);
  assert.equal(isActivated({ plan: 'pro', renewalDate: '2026-10-01' }, { plan: 'pro', renewalDate: '2026-11-01' }, 'pro'), true);
});

await check('polling stops when the backend reports the plan', async () => {
  let n = 0;
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {},
    fetchImpl: async () => { n++; return json(200, { data: { plan: n >= 3 ? 'pro' : 'free', renewalDate: null } }); },
  });
  assert.equal(ok, true);
  assert.equal(n, 3);
});

await check('polling times out instead of claiming success', async () => {
  let t = 0;
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    timeoutMs: 10, intervalMs: 5, now: () => t, sleep: async (ms) => { t += ms; },
    fetchImpl: async () => json(200, { data: { plan: 'free' } }),
  });
  assert.equal(ok, false);
});

await check('polling survives network errors but surfaces an expired login', async () => {
  let n = 0;
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {},
    fetchImpl: async () => { n++; if (n === 1) throw new TypeError('network'); return json(n === 2 ? 502 : 200, { data: { plan: 'pro' } }); },
  });
  assert.equal(ok, true);
  await assert.rejects(waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {}, fetchImpl: async () => json(401, {}),
  }), (e) => e.status === 401);
});

await check('polling with orderNo treats reconcile paid as activation even if subscription lags', async () => {
  const urls = [];
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {},
    orderNo: 'CF1',
    fetchImpl: async (url) => {
      urls.push(String(url));
      if (String(url).includes('/billing/orders/reconcile')) return json(200, { data: { status: 'paid' } });
      return json(200, { data: { plan: 'free', renewalDate: null } });
    },
  });
  assert.equal(ok, true);
  assert.ok(urls.some((url) => url.includes('/billing/subscription')));
  assert.ok(urls.some((url) => url.includes('/billing/orders/reconcile')));
});

await check('polling with orderNo stops when reconcile reports the order closed', async () => {
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {},
    orderNo: 'CF1',
    fetchImpl: async (url) => {
      if (String(url).includes('/billing/orders/reconcile')) return json(200, { data: { status: 'closed' } });
      return json(200, { data: { plan: 'free', renewalDate: null } });
    },
  });
  assert.equal(ok, false);
});

await check('polling with orderNo keeps waiting after a transient reconcile error', async () => {
  let reconciles = 0;
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {},
    orderNo: 'CF1',
    fetchImpl: async (url) => {
      if (String(url).includes('/billing/orders/reconcile')) {
        reconciles++;
        if (reconciles === 1) return json(503, { message: '支付平台暂未确认订单状态，请稍后核对' });
        return json(200, { data: { status: 'paid' } });
      }
      return json(200, { data: { plan: 'free', renewalDate: null } });
    },
  });
  assert.equal(ok, true);
  assert.equal(reconciles, 2);
});

await check('polling without orderNo does not call reconcile', async () => {
  const urls = [];
  let n = 0;
  const ok = await waitForActivation({ plan: 'free', renewalDate: null }, 'pro', {
    sleep: async () => {},
    fetchImpl: async (url) => {
      urls.push(String(url));
      n++;
      return json(200, { data: { plan: n >= 2 ? 'pro' : 'free', renewalDate: null } });
    },
  });
  assert.equal(ok, true);
  assert.ok(urls.every((url) => url.includes('/billing/subscription')));
  assert.equal(urls.some((url) => url.includes('/reconcile')), false);
});

await check('alipay synchronous return is recognised for page and wap pay', () => {
  const p = new URLSearchParams('out_trade_no=CF1&method=alipay.trade.page.pay.return&sign=x');
  assert.equal(isAlipayReturn(p), true);
  assert.equal(isAlipayReturn(new URLSearchParams('out_trade_no=CF1&method=alipay.trade.wap.pay.return')), true);
  assert.equal(isAlipayReturn(new URLSearchParams('plan=pro')), false);
  assert.equal(detectAlipayPayScene('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'wap');
  assert.equal(detectAlipayPayScene('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'page');
});

await check('payment status comes from the backend and keeps Alipay closed when unconfigured', async () => {
  const status = await fetchPaymentStatus(async (url) => {
    assert.equal(url, '/api/v1/billing/payment-status');
    return json(200, { data: { wechat: true, alipay: false, notice: '已接通的通道会走真实支付下单。', alipayNotice: '支付宝尚未开通。商户资料配置完成后即可使用，当前不会发起支付宝扣款。' } });
  });
  assert.equal(status.wechat, true);
  assert.equal(status.alipay, false);
  assert.match(status.alipayNotice, /尚未开通/);
});

await check('signed-in plan cards show current, renewal, included, and upgrade states', () => {
  const now = Date.parse('2026-12-21T00:00:00+08:00');
  const creator = { plan: 'creator', renewalDate: '2027-01-20T00:00:00.000Z', expired: false };
  const guestCreator = planCardState({ planId: 'creator', snapshot: null, yearly: false, now });
  assert.equal(guestCreator.buttonText, '立即开通');
  assert.equal(guestCreator.disabled, false);

  const current = planCardState({ planId: 'creator', snapshot: creator, yearly: false, now });
  assert.equal(current.current, true);
  assert.equal(current.renewing, true);
  assert.equal(current.buttonText, '续费 1 个月');
  assert.match(current.badge ?? '', /当前套餐 · 有效期至 2027-01-20/);
  assert.equal(checkoutModalTitle('创作者', current), '续费创作者');

  const yearlyRenew = planCardState({ planId: 'creator', snapshot: creator, yearly: true, quote: { isUpgrade: true, creditAmount: 59 }, now });
  assert.equal(yearlyRenew.buttonText, '升级补差价');
  assert.equal(checkoutModalTitle('创作者', yearlyRenew), '升级到创作者');
  const yearlyCurrent = planCardState({ planId: 'creator', snapshot: creator, yearly: true, now });
  assert.equal(yearlyCurrent.buttonText, '续费 1 年');

  const upgrade = planCardState({
    planId: 'pro', snapshot: creator, yearly: false, now,
    quote: { isUpgrade: true, creditAmount: 59 },
  });
  assert.equal(upgrade.buttonText, '升级补差价');
  assert.equal(upgrade.upgrading, true);
  assert.equal(checkoutModalTitle('专业版', upgrade), '升级到专业版');

  const included = planCardState({
    planId: 'creator',
    snapshot: { plan: 'pro', renewalDate: '2027-01-20T00:00:00.000Z' },
    yearly: false,
    now,
  });
  assert.equal(included.buttonText, '已包含在当前套餐');
  assert.equal(included.disabled, true);

  const expired = planCardState({
    planId: 'creator',
    snapshot: { plan: 'creator', renewalDate: '2026-01-01T00:00:00.000Z', expired: true },
    yearly: false,
    now,
  });
  assert.equal(expired.buttonText, '立即开通');
  assert.equal(expired.current, false);
});

await check('pricing page creates orders instead of always sending users to login', () => {
  const page = fs.readFileSync(path.join(ROOT, 'src/app/(main)/pricing/page.tsx'), 'utf8');
  assert.match(page, /createCheckoutOrder\(/);
  assert.match(page, /fetchPaymentStatus\(/);
  assert.match(page, /detectAlipayPayScene\(/);
  assert.match(page, /fetchUpgradeQuotes\(/);
  assert.match(page, /fetchSubscriptionSnapshot\(/);
  assert.match(page, /planCardState\(/);
  assert.match(page, /refreshMembership\(/);
  const payment = fs.readFileSync(path.join(ROOT, 'src/lib/payment-service.ts'), 'utf8');
  assert.match(payment, /升级补差价/);
  assert.match(payment, /当前套餐 · 有效期至/);
  assert.match(payment, /已包含在当前套餐/);
  assert.match(payment, /续费 1 个月/);
  assert.match(page, /这是续费，不是重复购买同一时段/);
  assert.match(page, /waitForActivation\(before, planId, \{ signal: controller\.signal, orderNo \}\)/);
  assert.match(page, /fetchCurrentUser\(\)/);
  assert.match(page, /<QRCode/);
  const handler = page.slice(page.indexOf('const handlePurchase'), page.indexOf('const confirmPayment'));
  assert.match(handler, /if \(!user\)/, 'login redirect must only happen for signed-out users');
  assert.doesNotMatch(page, /amount\s*:\s*(plan|checkoutPlan)/, 'client must not send an amount');
});

await check('ALIPAY_RETURN_URL example path exists and forwards to pricing', () => {
  const file = path.join(ROOT, 'src/app/payment/result/page.tsx');
  assert.ok(fs.existsSync(file));
  assert.match(fs.readFileSync(file, 'utf8'), /redirect\(query \? `\/pricing\?\$\{query\}`/);
});

await check('login returns to the page that sent the user there (pricing checkout resumes)', () => {
  assert.equal(safeRedirectTarget('/pricing?plan=pro'), '/pricing?plan=pro');
  assert.equal(safeRedirectTarget('/accounts'), '/accounts');
  assert.equal(safeRedirectTarget(null), '/studio');
  for (const bad of ['//evil.com/x', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/login?redirect=/x', '/\tfoo']) {
    assert.equal(safeRedirectTarget(bad), '/studio', bad);
  }
  const login = fs.readFileSync(path.join(ROOT, 'src/app/(auth)/login/page.tsx'), 'utf8');
  assert.match(login, /safeRedirectTarget\(/);
  assert.match(login, /redirect/);
  assert.doesNotMatch(login, /router\.push\('\/overview'\)/);
});

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log('All checkout tests passed');
