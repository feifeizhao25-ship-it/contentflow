import 'package:contentflow_cn/config/cn_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('未配置时渠道为空，配置后按逗号拆开', () {
    expect(AppConfig.paymentMethods, isEmpty);
    expect(paymentMethodsFromConfig(''), isEmpty);
    expect(paymentMethodsFromConfig(' , '), isEmpty);
    expect(paymentMethodsFromConfig('alipay, wechat_pay'), ['alipay', 'wechat_pay']);
  });
}
