import assert from 'node:assert/strict';
import { paymentMethodsFrom } from '../src/lib/payment-methods.ts';

assert.deepEqual(paymentMethodsFrom(undefined), []);
assert.deepEqual(paymentMethodsFrom(''), []);
assert.deepEqual(paymentMethodsFrom(' , '), []);
assert.deepEqual(paymentMethodsFrom('wechat, alipay'), ['wechat', 'alipay']);
console.log('payment-methods ok');
