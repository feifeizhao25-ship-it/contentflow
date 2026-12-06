import 'package:contentflow_global/config/global_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('unset payment providers stay empty and a config string splits', () {
    expect(AppConfig.paymentMethods, isEmpty);
    expect(paymentMethodsFromConfig(''), isEmpty);
    expect(paymentMethodsFromConfig(' , '), isEmpty);
    expect(paymentMethodsFromConfig('stripe, paypal'), ['stripe', 'paypal']);
  });
}
