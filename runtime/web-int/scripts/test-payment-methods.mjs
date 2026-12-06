import assert from 'node:assert/strict';
import { paymentMethodsFrom } from '../src/lib/payment-methods.ts';

assert.deepEqual(paymentMethodsFrom(undefined), []);
assert.deepEqual(paymentMethodsFrom(''), []);
assert.deepEqual(paymentMethodsFrom(' , '), []);
assert.deepEqual(paymentMethodsFrom('stripe, paypal'), ['stripe', 'paypal']);
console.log('payment-methods ok');
