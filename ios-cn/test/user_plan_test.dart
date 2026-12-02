import 'package:contentflow_cn/data/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('付费档在 user.tenant.plan，不因顶层没有 plan 显示免费版', () {
    final user = User.fromJson({
      'id': 'u1',
      'name': '甲',
      'tenant': {'plan': 'pro'},
    });
    expect(user.plan, 'pro');
    expect(user.planText, '个人版');
  });
}
