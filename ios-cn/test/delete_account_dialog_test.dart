// AND-DEL-01：注销弹窗关闭并推进退场动画时，密码输入控制器不能提前释放。
// D-06：错密码 401 时弹窗留在原地并展示后端文案；成功后关闭弹窗并提示已注销。
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/subscription_status.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/account/account_screen.dart';
import 'package:contentflow_cn/features/account/plan_usage_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _Store implements SecretStore {
  @override
  Future<void> delete({required String key}) async {}
  @override
  Future<String?> read({required String key}) async => null;
  @override
  Future<void> write({required String key, required String value}) async {}
}

class _DeleteApi extends ApiClient {
  _DeleteApi() : super(TokenStorage(store: _Store()), baseUrl: 'https://test.invalid/api/v1');

  Object? error;
  int calls = 0;
  String? lastPassword;

  @override
  Future<void> deleteAccount({String? password}) async {
    calls += 1;
    lastPassword = password;
    if (error != null) throw error!;
  }
}

User _user() => User(
      id: 'u',
      name: '小林',
      plan: 'pro',
      apiUsage: 0,
      apiLimit: 1000,
      storageUsage: 0,
      storageLimit: 500,
    );

SubscriptionStatus _plan() => SubscriptionStatus.fromJson({
      'plan': 'pro',
      'quotaStatus': 'confirmed',
      'aiTokens': {'limit': 1000, 'used': 250, 'reserved': 0, 'remaining': 750, 'unlimited': false},
      'limits': {'max_accounts': 10},
      'period': '2026-12',
    });

const _wallet = VideoWallet(
  balanceSeconds: 6,
  notice: '不列入会员，单独计费，单条最长 20 秒',
  paymentNotice: '当前为模拟支付，未接入真实扣款',
  includedInMembership: false,
);

Future<void> _openDeleteDialog(WidgetTester tester) async {
  await tester.ensureVisible(find.text('注销账号'));
  await tester.tap(find.text('注销账号'));
  await tester.pumpAndSettle();
  expect(find.byType(DeleteAccountDialog), findsOneWidget);
  expect(find.byKey(const ValueKey('delete-account-password')), findsOneWidget);
}

Future<void> _fillAndConfirm(WidgetTester tester, String password) async {
  await tester.enterText(find.byKey(const ValueKey('delete-account-password')), password);
  await tester.tap(find.byKey(const ValueKey('delete-account-ack')));
  await tester.pump();
  await tester.tap(find.text('确认注销'));
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<void> pumpAccount(WidgetTester tester, _DeleteApi api) async {
    tester.view.physicalSize = const Size(420, 2800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(api),
        userProvider.overrideWith((ref) async => _user()),
        subscriptionStatusProvider.overrideWith((ref) async => _plan()),
        videoWalletProvider.overrideWith((ref) async => _wallet),
        videoJobsProvider.overrideWith((ref) async => <VideoJob>[]),
      ],
      child: const MaterialApp(home: AccountScreen()),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('正确密码注销成功后推进退场动画，不出现已释放控制器异常', (tester) async {
    final api = _DeleteApi();
    await pumpAccount(tester, api);
    await _openDeleteDialog(tester);
    await _fillAndConfirm(tester, 'correct-password');
    await tester.pump();
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(api.calls, 1);
    expect(api.lastPassword, 'correct-password');
    expect(find.byType(DeleteAccountDialog), findsNothing);
    expect(find.text('账号已注销'), findsOneWidget);
    expect(find.textContaining('used after being disposed'), findsNothing);
  });

  testWidgets('错误密码返回 401 时弹窗不关闭，并展示密码不正确', (tester) async {
    final api = _DeleteApi()..error = ApiException('密码不正确', statusCode: 401);
    await pumpAccount(tester, api);
    await _openDeleteDialog(tester);
    await _fillAndConfirm(tester, 'wrong-password');
    await tester.pump();
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(api.calls, 1);
    expect(api.lastPassword, 'wrong-password');
    expect(find.byType(DeleteAccountDialog), findsOneWidget);
    expect(find.byKey(const ValueKey('delete-account-error')), findsOneWidget);
    expect(find.text('密码不正确'), findsOneWidget);
    expect(find.text('确认注销'), findsOneWidget);
    expect(find.text('账号已注销'), findsNothing);
  });
}
