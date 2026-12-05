// Diagnosis report U-08: the global apps had no in-app delete-account entry (the CN apps do).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_global/core/providers.dart';
import 'package:contentflow_global/data/api_client.dart';
import 'package:contentflow_global/data/api_exception.dart';
import 'package:contentflow_global/data/models.dart';
import 'package:contentflow_global/data/subscription_status.dart';
import 'package:contentflow_global/features/account/account_screen.dart';
import 'package:contentflow_global/features/account/plan_usage_screen.dart';

class _FakeApi implements ApiClient {
  _FakeApi({this.error});
  final Object? error;
  final List<String?> calls = [];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);

  @override
  Future<void> deleteAccount({String? password}) async {
    calls.add(password);
    if (error != null) throw error!;
  }
}

Widget _app(_FakeApi api) => ProviderScope(
  overrides: [
    apiClientProvider.overrideWithValue(api),
    authStateProvider.overrideWith((ref) async => true),
    subscriptionStatusProvider.overrideWith(
      (ref) async => SubscriptionStatus.fromJson({
        'plan': 'free',
        'quotaStatus': 'confirmed',
        'aiTokens': {'limit': 1000, 'used': 0, 'reserved': 0, 'remaining': 1000, 'unlimited': false},
        'expired': false,
        'limits': {},
        'period': '2026-12',
      }),
    ),
    userProvider.overrideWith(
      (ref) async => User(
        id: 'u',
        name: 'Ada',
        plan: 'pro',
        apiUsage: 0,
        apiLimit: 1000,
        storageUsage: 0,
        storageLimit: 500,
      ),
    ),
  ],
  child: const MaterialApp(home: AccountScreen()),
);

Future<void> _openDialog(WidgetTester tester, _FakeApi api) async {
  tester.view.physicalSize = const Size(900, 2600);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(_app(api));
  await tester.pumpAndSettle();
  expect(find.text('Privacy & account'), findsOneWidget);
  await tester.tap(find.byKey(const Key('delete-account-tile')));
  await tester.pumpAndSettle();
  expect(find.text('Delete account?'), findsOneWidget);
}

void main() {
  testWidgets('delete account needs the acknowledgement, then calls the server', (tester) async {
    final api = _FakeApi();
    await _openDialog(tester, api);
    final confirm = tester.widget<TextButton>(find.byKey(const Key('delete-account-confirm')));
    expect(confirm.onPressed, isNull);
    await tester.enterText(find.byKey(const Key('delete-account-password')), 'pw-123');
    await tester.tap(find.byKey(const Key('delete-account-ack')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('delete-account-confirm')));
    await tester.pumpAndSettle();
    expect(api.calls, ['pw-123']);
    expect(find.text('Your account has been deleted'), findsOneWidget);
  });

  testWidgets('cancel does not call the server', (tester) async {
    final api = _FakeApi();
    await _openDialog(tester, api);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(api.calls, isEmpty);
  });

  testWidgets('a Chinese server error never reaches the English UI', (tester) async {
    final api = _FakeApi(error: ApiException('服务器错误', statusCode: 500));
    await _openDialog(tester, api);
    await tester.tap(find.byKey(const Key('delete-account-ack')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('delete-account-confirm')));
    await tester.pumpAndSettle();
    expect(find.text('Could not delete your account. Please try again in a moment.'), findsOneWidget);
    expect(find.textContaining('服务器'), findsNothing);
  });

  test('wrong password and rate limit map to English text', () {
    expect(AccountScreen.deleteAccountErrorText(ApiException('密码不正确', statusCode: 401)),
        'That password is not correct. Please try again.');
    expect(AccountScreen.deleteAccountErrorText(ApiException('x', statusCode: 429)),
        'Too many attempts. Please wait a minute and try again.');
  });
}
