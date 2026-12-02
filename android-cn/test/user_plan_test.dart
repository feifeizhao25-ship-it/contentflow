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

  test('顶层 plan 仍可用，两边都没有时才是免费版', () {
    expect(User.fromJson({'id': 'u1', 'name': '甲', 'plan': 'team'}).planText, '团队版');
    expect(User.fromJson({'id': 'u1', 'name': '甲'}).plan, 'free');
    expect(User.fromJson({'id': 'u1', 'name': '甲', 'plan': 'free', 'tenant': {'plan': 'enterprise'}}).plan, 'enterprise');
  });
}
