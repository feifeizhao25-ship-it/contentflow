// XG-分5：合规结果分三栏。五类行业专项要么被标出，要么写在「这一项没有检查」里。
// 模拟器/组件测试，不是真机。
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/compliance_columns.dart';
import 'package:contentflow_cn/features/create/create_screen.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _industryUnchecked = [
  '医疗广告所需的诊疗资质，以及「不能替代诊疗」以外的专项审查',
  '保健食品的注册或备案功效，这里只做文字筛查',
  '母婴食品和婴幼儿配方的专项审查',
  '教育培训广告的办学资质',
  '金融广告的经营资质',
];

ComplianceColumnView _sample({List<ComplianceHit> hits = const [], String level = 'clear'}) {
  return ComplianceColumnView(
    level: level,
    disclaimer: '这不是法律意见。',
    rulesChecked: 18,
    hits: hits,
    notChecked: _industryUnchecked,
  );
}

class _PackApi extends ApiClient {
  _PackApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<ContentPack> generateContentPack({required String topic, int titleCount = 5, List<String>? platforms, List<String>? avoidTerms}) async {
    return ContentPack(
      id: 'p1',
      topic: topic,
      titles: const ['样稿标题'],
      hooks: const ['先说结论'],
      script: '这是一篇样稿。',
      hashtags: const ['#样稿'],
      createdAt: DateTime.utc(2026, 12, 6),
      compliance: _sample(),
    );
  }
}

void main() {
  test('五类行业写在未检查栏，已检查栏不把未命中说成可以发布', () {
    final columns = buildComplianceColumns(_sample());
    expect(columns.found, isEmpty);
    expect(columns.checkedSummary, contains('已检查 18 条规则'));
    expect(columns.checkedSummary, contains('不代表可以发布'));
    for (final line in _industryUnchecked) {
      expect(columns.missed, contains(line));
    }
  });

  test('命中的行业宣称进「发现的问题」，未检查清单仍保留', () {
    final columns = buildComplianceColumns(_sample(
      level: 'violation',
      hits: const [ComplianceHit(ruleId: 'CN-INDUSTRY-001', blocking: true, reason: '疑似包含需要专项资质与证据复核的行业承诺')],
    ));
    expect(columns.found.single, contains('拦截'));
    expect(columns.found.single, contains('专项资质'));
    expect(columns.missed, contains('金融广告的经营资质'));
  });

  test('接口同时给 camelCase 与 snake_case 时都能读出未检查清单', () {
    final parsed = ComplianceColumnView.tryParse({
      'level': 'risk',
      'rules_checked': 9,
      'not_checked': ['医疗广告所需的诊疗资质，以及「不能替代诊疗」以外的专项审查'],
      'candidate_hits': [
        {'ruleId': 'CN-CAND-1', 'severity': 'review', 'reason': '候选规则待核对'},
      ],
    });
    expect(parsed, isNotNull);
    final columns = buildComplianceColumns(parsed!);
    expect(columns.checkedSummary, contains('已检查 9 条规则'));
    expect(columns.missed.single, contains('医疗'));
    expect(columns.found.single, contains('待审核'));
  });

  testWidgets('生成成功后创作页展示三栏和五类未检查项（非真机）', (tester) async {
    tester.view.physicalSize = const Size(800, 4000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_PackApi())],
      child: const MaterialApp(home: Scaffold(body: CreateScreen())),
    ));
    await tester.enterText(find.byType(TextField).first, '保健品能根治失眠');
    await tester.tap(find.text('生成内容包'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('发现的问题'), findsOneWidget);
    expect(find.text('已检查没问题'), findsOneWidget);
    expect(find.text('这一项没有检查'), findsOneWidget);
    expect(find.text('这批已启用的规则没有命中。'), findsOneWidget);
    for (final line in _industryUnchecked) {
      expect(find.text(line), findsOneWidget);
    }
    expect(find.textContaining('不代表可以发布'), findsOneWidget);
  });

  testWidgets('被拦下的样稿同时标出问题和未检查项（非真机）', (tester) async {
    tester.view.physicalSize = const Size(800, 4000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final req = RequestOptions(path: '/content-pack/generate');
    final blocked = ApiException.fromDio(DioException(
      requestOptions: req,
      type: DioExceptionType.badResponse,
      response: Response(requestOptions: req, statusCode: 400, data: {
        'success': false,
        'error': {
          'code': 'CONTENT_COMPLIANCE_BLOCKED',
          'message': '内容未通过发布前合规检查，请根据命中规则修改后重试。这不是法律意见。',
          'compliance': {
            'level': 'violation',
            'disclaimer': '这不是法律意见。',
            'rulesChecked': 18,
            'hits': [
              {'ruleId': 'CN-INDUSTRY-001', 'severity': 'block', 'reason': '疑似包含需要专项资质与证据复核的行业承诺', 'matchedTerms': ['根治']},
            ],
            'notChecked': _industryUnchecked,
          },
        },
      }),
    ));

    await tester.pumpWidget(ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(_ThrowingApi(blocked)),
      ],
      child: const MaterialApp(home: Scaffold(body: CreateScreen())),
    ));
    await tester.enterText(find.byType(TextField).first, '这个课程保证提分');
    await tester.tap(find.text('生成内容包'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('发现的问题'), findsOneWidget);
    expect(find.textContaining('拦截：疑似包含需要专项资质'), findsOneWidget);
    expect(find.text('教育培训广告的办学资质'), findsOneWidget);
    expect(find.text('金融广告的经营资质'), findsOneWidget);
  });
}

class _ThrowingApi extends ApiClient {
  _ThrowingApi(this.error) : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');
  final ApiException error;

  @override
  Future<ContentPack> generateContentPack({required String topic, int titleCount = 5, List<String>? platforms, List<String>? avoidTerms}) async {
    throw error;
  }
}
