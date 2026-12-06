import 'package:contentflow_cn/config/cn_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('在线支付渠道保持为空', () {
    expect(AppConfig.paymentMethods, isEmpty);
  });
}
