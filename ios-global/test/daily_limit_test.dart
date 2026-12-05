import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_global/core/providers.dart';
import 'package:contentflow_global/data/api_client.dart';
import 'package:contentflow_global/data/api_exception.dart';
import 'package:contentflow_global/data/models.dart';
import 'package:contentflow_global/data/token_storage.dart';
import 'package:contentflow_global/features/create/create_screen.dart';
import 'package:contentflow_global/features/create/generate_status.dart';

const _fixed = "Today's AI usage limit has been reached. Please try again tomorrow.";
// The server text may carry amounts one day: the UI must never show it as is.
const _backendText = 'The AI service has reached its daily limit (spent 123.45 of 100.00 CNY). Please try again tomorrow.';
final _amountOrMoney = RegExp(r'[0-9$]|CNY|RMB|USD|yuan', caseSensitive: false);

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
    String? targetMarket,
    String? material,
    List<String>? platforms,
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
    test('envelope body {error: {code}} gives the fixed English sentence, never the server text', () {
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
      final e = ApiException.fromDio(_dio({'message': 'Upstream is busy. Please retry.', 'error': 'Service Unavailable'}));
      expect(e.dailyLimit, isFalse);
      expect(e.message, 'Upstream is busy. Please retry.');
      final noBody = ApiException.fromDio(_dio(null));
      expect(noBody.dailyLimit, isFalse);
      expect(noBody.message, ApiException.statusMessage(503));
    });

    test('the tenant budget code AI_DAILY_LIMIT (429) uses the same fixed sentence', () {
      final e = ApiException.fromDio(_dio({'error': 'AI_DAILY_LIMIT', 'message': 'Spent 123.45 of 100.00 CNY.'}, status: 429));
      expect(e.dailyLimit, isTrue);
      expect(e.message, _fixed);
      expect(e.message, isNot(matches(_amountOrMoney)));
    });
  });

  group('GenerateStatusCard with dailyLimit', () {
    Widget wrap(Widget child) => MaterialApp(home: Scaffold(body: Padding(padding: const EdgeInsets.all(16), child: child)));

    testWidgets('shows only the fixed sentence: no "Try again", nothing that says generated', (tester) async {
      await tester.pumpWidget(wrap(GenerateStatusCard(
        generating: false,
        elapsedSeconds: 0,
        error: _fixed,
        dailyLimit: true,
        onRetry: () => fail('retry must not be offered'),
      )));
      expect(find.text(_fixed), findsOneWidget);
      expect(find.text('Try again'), findsNothing);
      expect(find.byType(OutlinedButton), findsNothing);
      expect(find.textContaining('generated', findRichText: true), findsNothing);
      expect(find.textContaining('ready', findRichText: true), findsNothing);
    });

    testWidgets('without dailyLimit the retry button is still there', (tester) async {
      await tester.pumpWidget(wrap(GenerateStatusCard(generating: false, elapsedSeconds: 0, error: 'Generation failed. Please try again.', onRetry: () {})));
      expect(find.text('Try again'), findsOneWidget);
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
    await tester.tap(find.text('Generate content pack'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(api.calls, 1);
    expect(find.byKey(const ValueKey('generate-error')), findsOneWidget);
    expect(find.text(_fixed), findsOneWidget);
    expect(find.textContaining('CNY'), findsNothing);
    expect(find.text('Try again'), findsNothing);
    expect(find.textContaining('Content pack ready'), findsNothing);
    final button = tester.widget<ElevatedButton>(find.widgetWithText(ElevatedButton, 'Generate content pack'));
    expect(button.onPressed, isNull);

    await tester.tap(find.text('Generate content pack'), warnIfMissed: false);
    await tester.pump();
    expect(api.calls, 1);
  });
}
