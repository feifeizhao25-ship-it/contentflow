import 'package:contentflow_global/config/global_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('online payment providers stay unset', () {
    expect(AppConfig.paymentMethods, isEmpty);
  });
}
