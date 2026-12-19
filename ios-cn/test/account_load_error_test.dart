// 「我的」页：用户信息请求失败时不能停在一句提示上。要能点「重试」，也能下拉重新拉取。
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/subscription_status.dart';
import 'package:contentflow_cn/features/account/account_screen.dart';
import 'package:contentflow_cn/features/account/plan_usage_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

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

Future<void> _pull(WidgetTester tester, Finder target) async {
  await tester.timedDrag(target, const Offset(0, 900), const Duration(milliseconds: 400));
  await tester.pump();
  await tester.pump(const Duration(seconds: 1));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('用户信息失败时可以点重试，也可以下拉重新拉取', (tester) async {
    tester.view.physicalSize = const Size(420, 2800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    var calls = 0;
    await tester.pumpWidget(ProviderScope(
      overrides: [
        userProvider.overrideWith((ref) async {
          calls += 1;
          if (calls < 3) throw ApiException('请求失败，请稍后再试', statusCode: 503);
          return _user();
        }),
        subscriptionStatusProvider.overrideWith((ref) async => _plan()),
        videoWalletProvider.overrideWith((ref) async => _wallet),
        videoJobsProvider.overrideWith((ref) async => <VideoJob>[]),
      ],
      child: const MaterialApp(home: AccountScreen()),
    ));
    await tester.pumpAndSettle();

    expect(find.text('请求失败，请稍后再试'), findsOneWidget);
    expect(find.byKey(const ValueKey('account-retry')), findsOneWidget);
    expect(find.text('重试'), findsOneWidget);
    expect(find.byType(RefreshIndicator), findsOneWidget);
    expect(calls, 1);

    await _pull(tester, find.byKey(const ValueKey('account-error')));
    expect(find.text('请求失败，请稍后再试'), findsOneWidget);
    expect(find.text('重试'), findsOneWidget);
    expect(calls, greaterThanOrEqualTo(2));

    await tester.tap(find.byKey(const ValueKey('account-retry')));
    await tester.pump();
    await tester.pumpAndSettle();

    expect(find.text('小林'), findsOneWidget);
    expect(find.text('个人版'), findsWidgets);
    expect(find.text('请求失败，请稍后再试'), findsNothing);
    expect(find.byKey(const ValueKey('account-retry')), findsNothing);
    expect(find.byType(RefreshIndicator), findsOneWidget);
    expect(find.text('退出登录'), findsOneWidget);
    expect(find.text('隐私政策'), findsOneWidget);
    expect(find.text('关于分发侠'), findsOneWidget);
  });

  testWidgets('正常资料页下拉会重新拉取用户信息', (tester) async {
    tester.view.physicalSize = const Size(420, 2800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    var calls = 0;
    await tester.pumpWidget(ProviderScope(
      overrides: [
        userProvider.overrideWith((ref) async {
          calls += 1;
          return _user();
        }),
        subscriptionStatusProvider.overrideWith((ref) async => _plan()),
        videoWalletProvider.overrideWith((ref) async => _wallet),
        videoJobsProvider.overrideWith((ref) async => <VideoJob>[]),
      ],
      child: const MaterialApp(home: AccountScreen()),
    ));
    await tester.pumpAndSettle();
    expect(find.text('小林'), findsOneWidget);
    expect(find.text('个人版'), findsWidgets);
    expect(calls, 1);

    await _pull(tester, find.byType(CustomScrollView));
    expect(calls, greaterThanOrEqualTo(2));
    expect(find.text('小林'), findsOneWidget);
    expect(find.byType(RefreshIndicator), findsOneWidget);
    expect(find.text('退出登录'), findsOneWidget);
    expect(find.text('隐私与账号'), findsOneWidget);
  });
}
