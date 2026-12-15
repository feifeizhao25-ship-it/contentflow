import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/subscription_status.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/account/account_screen.dart';
import 'package:contentflow_cn/features/account/account_slots.dart';
import 'package:contentflow_cn/features/account/plan_usage_screen.dart';
import 'package:contentflow_cn/features/account/platform_auth_page.dart';
import 'package:contentflow_cn/features/create/platform_options.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _AccountsApi extends ApiClient {
  _AccountsApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<List<Map<String, dynamic>>> listPlatformAccounts() async => [
        {'platform': 'xhs', 'account_name': '门店号', 'status': 'active', 'auth_type': 'placeholder', 'within_plan': true},
        {'platform': 'douyin', 'account_name': '停用号', 'status': 'expired', 'auth_type': 'oauth', 'within_plan': false},
      ];
}

void main() {
  test('备案位默认不出现编号，续费说明不出现价格', () {
    const slot = FilingNumbers();
    expect(slot.line('ICP 备案号', ''), 'ICP 备案号：未配置');
    expect(slot.line('ICP 备案号', ''), isNot(contains(RegExp(r'\d{5,}'))));
    expect(autoRenewCopy(enabled: false), contains('开关关闭'));
    expect(autoRenewCopy(enabled: false), isNot(contains('元')));
    expect(autoRenewCopy(enabled: true), contains('不展示周期'));
  });

  test('未接通和超额停用逐个标出', () {
    expect(accountRunLabel(status: 'active', authType: 'placeholder'), '未接通');
    expect(accountRunLabel(status: 'active', authType: 'oauth', withinPlan: false), '已暂停（超出套餐名额）');
    expect(accountRunLabel(status: 'expired', authType: 'oauth'), '授权已过期');
  });

  test('平台改写带上规则版本', () {
    final payload = PlatformPayload.fromJson({'platform': 'xhs', 'body': '正文', 'rule_version': 'cf-adapt-2026-11-30'});
    expect(payload.ruleVersion, 'cf-adapt-2026-11-30');
  });

  testWidgets('账号页留出备案位和自动续费说明（非真机）', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [
        subscriptionStatusProvider.overrideWith((ref) async => SubscriptionStatus.fromJson({
          'plan': 'free',
          'aiTokens': {'limit': 0, 'used': 0, 'reserved': 0, 'remaining': 0, 'unlimited': false},
          'limits': {},
          'period': '2026-12',
        })),
        userProvider.overrideWith((ref) async => User(id: 'u', name: '林晓', plan: 'free', apiUsage: 0, apiLimit: 0, storageUsage: 0, storageLimit: 0)),
      ],
      child: const MaterialApp(home: AccountScreen()),
    ));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.byKey(const ValueKey('filing-slot')), 400, scrollable: find.byType(Scrollable).first);
    expect(find.byKey(const ValueKey('filing-slot')), findsOneWidget);
    expect(find.text('ICP 备案号：未配置'), findsOneWidget);
    expect(find.byKey(const ValueKey('autorenew-slot')), findsOneWidget);
    expect(find.textContaining('元/'), findsNothing);
  });

  testWidgets('授权页标出未接通和停用（非真机）', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_AccountsApi())],
      child: const MaterialApp(home: PlatformAuthPage()),
    ));
    await tester.pump();
    await tester.pump();
    expect(find.textContaining('未接通'), findsOneWidget);
    expect(find.textContaining('已暂停（超出套餐名额）'), findsOneWidget);
  });

  testWidgets('适配卡写出规则版本（非真机）', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: PlatformAdapterSheet(payloads: {
          'xhs': PlatformPayload(platform: 'xhs', adaptedContent: '正文', ruleVersion: 'cf-adapt-2026-11-30'),
        }),
      ),
    ));
    expect(find.text('改写规则版本 cf-adapt-2026-11-30'), findsOneWidget);
  });
}
