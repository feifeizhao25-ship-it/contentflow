import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/core/refresh_workspace.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/subscription_status.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/account/account_screen.dart';
import 'package:contentflow_cn/features/account/plan_usage_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _SwitchApi extends ApiClient {
  _SwitchApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  User current = User(
    id: 'owner',
    name: '管理员甲',
    plan: 'pro',
    role: 'owner',
    apiUsage: 0,
    apiLimit: 1000,
    storageUsage: 0,
    storageLimit: 500,
  );

  @override
  Future<User> getUser() async => current;
}

User _member() => User(
      id: 'member',
      name: '成员乙',
      plan: 'free',
      role: 'member',
      apiUsage: 0,
      apiLimit: 100,
      storageUsage: 0,
      storageLimit: 100,
    );

SubscriptionStatus _plan() => SubscriptionStatus.fromJson({
      'plan': 'pro',
      'quotaStatus': 'confirmed',
      'aiTokens': {'limit': 1000, 'used': 10, 'reserved': 0, 'remaining': 990, 'unlimited': false},
      'limits': {'max_accounts': 10},
      'period': '2026-12',
    });

const _wallet = VideoWallet(
  balanceSeconds: 6,
  notice: '不列入会员，单独计费，单条最长 20 秒',
  paymentNotice: '当前为模拟支付，未接入真实扣款',
  includedInMembership: false,
);

void main() {
  testWidgets('同进程换账号后我的页立即显示新资料和权限入口', (tester) async {
    tester.view.physicalSize = const Size(420, 2800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final api = _SwitchApi();
    late WidgetRef captured;
    await tester.pumpWidget(ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(api),
        subscriptionStatusProvider.overrideWith((ref) async => _plan()),
        videoWalletProvider.overrideWith((ref) async => _wallet),
        videoJobsProvider.overrideWith((ref) async => <VideoJob>[]),
      ],
      child: MaterialApp(
        home: Consumer(builder: (context, ref, _) {
          captured = ref;
          return const AccountScreen();
        }),
      ),
    ));
    await tester.pumpAndSettle();

    expect(find.text('管理员甲'), findsOneWidget);
    expect(find.text('开票审核'), findsOneWidget);

    api.current = _member();
    clearAccountCaches(captured);
    await tester.pumpAndSettle();

    expect(find.text('成员乙'), findsOneWidget);
    expect(find.text('管理员甲'), findsNothing);
    expect(find.text('开票审核'), findsNothing);
  });
}
