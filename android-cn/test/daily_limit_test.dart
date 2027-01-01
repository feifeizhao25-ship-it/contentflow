import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/create_screen.dart';
import 'package:contentflow_cn/features/create/generate_status.dart';

const _fixed = '今天的 AI 额度已用完，请明天再试。';
// 将来后端原文可能带金额：界面不得原样展示。
const _backendText = '今日 AI 服务已达产品级用量上限（已用 ¥123.45 / 上限 ¥100.00），请明天再试';
final _amountOrMoney = RegExp(r'[0-9¥￥$]|元|CNY|RMB');

DioException _dio(Object? body, {int status = 503}) {
  final options = RequestOptions(path: '/content-pack/generate');
  return DioException(
    requestOptions: options,
    type: DioExceptionType.badResponse,
    response: Response(requestOptions: options, statusCode: status, data: body),
  );
}

class _LimitApi extends ApiClient {
  _LimitApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  int calls = 0;

  @override
  Future<ContentPack> generateContentPack({
    required String topic,
    int titleCount = 5,
    List<String>? platforms,
    List<String>? avoidTerms,
  }) async {
    calls++;
    throw ApiException.fromDio(_dio({
      'success': false,
      'error': {'code': 'AI_PRODUCT_DAILY_LIMIT', 'message': _backendText},
    }));
  }
}

void main() {
  group('ApiException.fromDio: AI_PRODUCT_DAILY_LIMIT', () {
    test('envelope body {error: {code}} gives the fixed Chinese sentence, never the backend text', () {
      final e = ApiException.fromDio(_dio({
        'success': false,
        'error': {'code': 'AI_PRODUCT_DAILY_LIMIT', 'message': _backendText},
      }));
      expect(e.dailyLimit, isTrue);
      expect(e.statusCode, 503);
      expect(e.timedOut, isFalse);
      expect(e.message, _fixed);
      expect(e.message, isNot(matches(_amountOrMoney)));
    });

    test('raw Nest body {error: CODE, message} is handled the same way', () {
      final e = ApiException.fromDio(_dio({'statusCode': 503, 'error': 'AI_PRODUCT_DAILY_LIMIT', 'message': _backendText}));
      expect(e.dailyLimit, isTrue);
      expect(e.message, _fixed);
    });

    test('a different 503 keeps the normal behaviour (not a daily limit)', () {
      final e = ApiException.fromDio(_dio({'success': false, 'error': {'code': 'SERVICE_UNAVAILABLE', 'message': '服务暂时不可用，请稍后重试'}}));
      expect(e.dailyLimit, isFalse);
      expect(e.message, '服务暂时不可用，请稍后重试');
      final noBody = ApiException.fromDio(_dio(null));
      expect(noBody.dailyLimit, isFalse);
      expect(noBody.message, ApiException.statusMessage(503));
    });

    test('the tenant budget code AI_DAILY_LIMIT (429) uses the same fixed sentence', () {
      final e = ApiException.fromDio(_dio({'error': 'AI_DAILY_LIMIT', 'message': '今日已花费 ¥123.45，上限 ¥100'}, status: 429));
      expect(e.dailyLimit, isTrue);
      expect(e.message, _fixed);
      expect(e.message, isNot(matches(_amountOrMoney)));
    });
  });

  group('GenerateStatusCard with dailyLimit', () {
    Widget wrap(Widget child) => MaterialApp(home: Scaffold(body: Padding(padding: const EdgeInsets.all(16), child: child)));

    testWidgets('shows only the fixed sentence: no retry, no rewrite, no 已生成', (tester) async {
      await tester.pumpWidget(wrap(GenerateStatusCard(
        generating: false,
        elapsedSeconds: 0,
        error: _fixed,
        dailyLimit: true,
        onRetry: () => fail('retry must not be offered'),
        onRewrite: (_) => fail('rewrite must not be offered'),
      )));
      expect(find.text(_fixed), findsOneWidget);
      expect(find.text('重新生成'), findsNothing);
      expect(find.text('按建议改写重试'), findsNothing);
      expect(find.byType(OutlinedButton), findsNothing);
      expect(find.byType(FilledButton), findsNothing);
      expect(find.textContaining('已生成'), findsNothing);
    });

    testWidgets('without dailyLimit the retry button is still there', (tester) async {
      await tester.pumpWidget(wrap(GenerateStatusCard(generating: false, elapsedSeconds: 0, error: '生成失败，请稍后重试', onRetry: () {})));
      expect(find.text('重新生成'), findsOneWidget);
    });
  });

  testWidgets('CreateScreen: the quota error shows the fixed sentence and turns generation off', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _LimitApi();
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(api)],
      child: const MaterialApp(home: Scaffold(body: CreateScreen())),
    ));
    await tester.enterText(find.byType(TextField).first, 'desk setup');
    await tester.tap(find.text('一键生成多端内容'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(api.calls, 1);
    expect(find.byKey(const ValueKey('generate-error')), findsOneWidget);
    expect(find.text(_fixed), findsOneWidget);
    expect(find.textContaining('产品级'), findsNothing);
    expect(find.textContaining('¥'), findsNothing);
    expect(find.text('重新生成'), findsNothing);
    expect(find.textContaining('已生成'), findsNothing);
    final button = tester.widget<ElevatedButton>(find.widgetWithText(ElevatedButton, '一键生成多端内容'));
    expect(button.onPressed, isNull);

    await tester.tap(find.text('一键生成多端内容'), warnIfMissed: false);
    await tester.pump();
    expect(api.calls, 1);
  });
}
