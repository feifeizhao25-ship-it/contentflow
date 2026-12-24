import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_cn/core/billing_order_fields.dart';

void main() {
  test('reads snake_case order_no from a real backend sample', () {
    const sample = {
      'order_no': 'CF1735000000abcdef',
      'payment_url': 'weixin://wxpay/bizpayurl?pr=sample',
      'status': 'pending',
    };
    expect(billingOrderNo(sample), 'CF1735000000abcdef');
    expect(billingPaymentUrl(sample), 'weixin://wxpay/bizpayurl?pr=sample');
  });

  test('reads both camelCase and snake_case when the backend returns aliases', () {
    const sample = {
      'orderNo': 'CF1735000000camel',
      'order_no': 'CF1735000000camel',
      'paymentUrl': 'weixin://wxpay/bizpayurl?pr=alias',
      'payment_url': 'weixin://wxpay/bizpayurl?pr=alias',
    };
    expect(billingOrderNo(sample), 'CF1735000000camel');
    expect(billingPaymentUrl(sample), 'weixin://wxpay/bizpayurl?pr=alias');
  });

  test('prefers camelCase when both aliases are present', () {
    expect(
      billingOrderNo({'orderNo': 'CF-CAMEL', 'order_no': 'CF-SNAKE'}),
      'CF-CAMEL',
    );
    expect(
      billingPaymentUrl({'paymentUrl': 'weixin://camel', 'payment_url': 'weixin://snake'}),
      'weixin://camel',
    );
  });

  test('enterprise and custom plans are not in-app payable', () {
    expect(isCustomOrEnterprisePlan({'id': 'enterprise'}), isTrue);
    expect(isCustomOrEnterprisePlan({'id': 'pro', 'custom': true}), isTrue);
    expect(isCustomOrEnterprisePlan({'id': 'pro', 'custom': false}), isFalse);
  });
}
