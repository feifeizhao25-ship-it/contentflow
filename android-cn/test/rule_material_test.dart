// XG-分4：规则资料横幅写真实状态，规则卡显示版本、生效、核对日期和出处。
// 审核人留空。组件测试，不是真机。
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/create_screen.dart';
import 'package:contentflow_cn/features/create/rule_material_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _payload = {
  'needsReview': true,
  'notice': '合规规则资料需要人工复核：规则资料尚未经人工审核（2 条由程序收集，没有具名审核人）。AI 生成仍然可用。',
  'ruleSetVersion': 'cn-content-2026.08.30',
  'sources': [
    {
      'name': '互联网广告管理办法',
      'state': 'unreviewed',
      'publishedAt': '2023-03-01T00:00:00Z',
      'lastCheckedAt': null,
      'sourceUrl': 'https://www.gov.cn/example-ad',
      'checkedBy': '不该出现的姓名',
    },
    {
      'name': '广告法',
      'state': 'pending_review',
      'published_at': '2018-10-26',
      'source_url': 'https://www.gov.cn/example-law',
    },
  ],
};

class _StatusApi extends ApiClient {
  _StatusApi(this.payload) : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');
  final Map<String, dynamic>? payload;

  @override
  Future<Map<String, dynamic>> fetchComplianceSourceStatus() async {
    final data = payload;
    if (data == null) throw ApiException('暂时无法读取规则资料状态');
    return data;
  }
}

void main() {
  test('横幅使用真实未审核状态，审核人姓名被丢掉', () {
    final view = parseRuleMaterial(_payload);
    expect(view.unreviewed, isTrue);
    expect(view.ruleSetVersion, 'cn-content-2026.08.30');
    expect(view.sources, hasLength(2));
    expect(view.sources.first.stateLabel, '待审核');
    expect(view.sources.first.effectiveDate, '2023-03-01');
    expect(view.sources.first.checkedDate, isEmpty);
    expect(view.sources.first.sourceUrl, 'https://www.gov.cn/example-ad');
    expect(view.sources.last.effectiveDate, '2018-10-26');
    expect(view.toString(), isNot(contains('不该出现的姓名')));
  });

  testWidgets('规则页展示横幅、版本、日期和出处，不出现审核人姓名（非真机）', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_StatusApi(_payload))],
      child: const MaterialApp(home: RuleMaterialPage()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text(kRuleMaterialUnreviewedBanner), findsOneWidget);
    expect(find.text('规则版本：cn-content-2026.08.30'), findsOneWidget);
    expect(find.text('待审核'), findsNWidgets(2));
    expect(find.text('生效日期：2023-03-01'), findsOneWidget);
    expect(find.text('核对日期：还没有核对日期'), findsNWidgets(2));
    expect(find.textContaining('https://www.gov.cn/example-ad'), findsOneWidget);
    expect(find.text('审核人留空'), findsNWidgets(2));
    expect(find.byKey(const ValueKey('reviewer-blank')), findsOneWidget);
    expect(find.textContaining('不该出现的姓名'), findsNothing);
    expect(find.textContaining('已审核'), findsNothing);
    expect(find.textContaining('已核验'), findsNothing);
  });

  testWidgets('读不到资料时是空状态，不编造规则卡（非真机）', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_StatusApi(null))],
      child: const MaterialApp(home: RuleMaterialPage()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byKey(const ValueKey('rule-material-empty')), findsOneWidget);
    expect(find.byKey(const ValueKey('rule-material-banner')), findsNothing);
    expect(find.text('互联网广告管理办法'), findsNothing);
  });

  testWidgets('创作页能打开规则资料（非真机）', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_StatusApi(_payload))],
      child: const MaterialApp(home: CreateScreen()),
    ));
    await tester.tap(find.byKey(const ValueKey('rule-material-entry')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text(kRuleMaterialUnreviewedBanner), findsOneWidget);
  });
}
