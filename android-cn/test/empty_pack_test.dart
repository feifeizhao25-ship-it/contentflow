// 服务端返回空内容包时（没有标题、钩子、正文、标签），不能提示「内容包已生成」当成功，
// 要显示明确的空结果提示，可以重试，也不能出现「保存到内容包」。
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/create_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _Api extends ApiClient {
  _Api(this.answer) : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');
  final Map<String, dynamic> answer;
  int calls = 0;

  @override
  Future<ContentPack> generateContentPack({
    required String topic,
    int titleCount = 5,
    List<String>? platforms,
    List<String>? avoidTerms,
  }) async {
    calls++;
    return ContentPack.fromJson(answer);
  }
}

Future<void> _generate(WidgetTester tester, _Api api) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [apiClientProvider.overrideWithValue(api)],
    child: const MaterialApp(home: Scaffold(body: CreateScreen())),
  ));
  await tester.enterText(find.byType(TextField).first, '冬季护肤');
  await tester.tap(find.text('一键生成多端内容'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
}

void main() {
  testWidgets('空内容包：不提示「内容包已生成」，显示空结果提示，不能保存', (tester) async {
    final api = _Api({'topic': '冬季护肤'});
    await _generate(tester, api);
    expect(api.calls, 1);
    expect(find.text('内容包已生成'), findsNothing);
    expect(find.textContaining('0 个标题'), findsNothing);
    expect(find.text('保存到内容包'), findsNothing);
    expect(find.textContaining('没有生成出内容'), findsOneWidget);
    expect(find.text('重新生成'), findsOneWidget);
  });

  testWidgets('只有空白字符的标题/正文也算空结果', (tester) async {
    final api = _Api({'topic': '冬季护肤', 'titles': ['  '], 'script': ' \n ', 'hooks': <String>[], 'hashtags': <String>[]});
    await _generate(tester, api);
    expect(find.text('内容包已生成'), findsNothing);
    expect(find.textContaining('没有生成出内容'), findsOneWidget);
  });

  testWidgets('有内容时照常显示「内容包已生成」', (tester) async {
    final api = _Api({'topic': '冬季护肤', 'titles': ['冬季护肤三步法'], 'script': '正文', 'hooks': <String>[], 'hashtags': <String>[]});
    await _generate(tester, api);
    expect(find.text('内容包已生成'), findsOneWidget);
    expect(find.textContaining('没有生成出内容'), findsNothing);
  });
}
