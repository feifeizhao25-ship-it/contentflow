import 'package:contentflow_global/data/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('a paid plan on user.tenant.plan is not shown as Free', () {
    final user = User.fromJson({
      'id': 'u1',
      'name': 'Mia',
      'tenant': {'plan': 'pro'},
    });
    expect(user.plan, 'pro');
    expect(user.planText, 'Pro');
  });
}
