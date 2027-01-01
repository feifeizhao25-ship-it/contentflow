import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/create_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _PackApi extends ApiClient {
  _PackApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<ContentPack> generateContentPack({
    required String topic,
    int titleCount = 5,
    List<String>? platforms,
    List<String>? avoidTerms,
  }) async {
    return ContentPack.fromJson({
      'id': 'c1',
      'topic': topic,
      'titles': ['手冲咖啡先看水温'],
      'hooks': ['先说结论'],
      'script': '【本内容由 AI 生成】\n今天把水温控制在刚好。',
      'hashtags': ['#手冲咖啡'],
    });
  }

  @override
  Future<Map<String, dynamic>> rewriteNativeTone({required String text, List<String>? platforms, String? topic, String? title}) async {
    return {
      'notice': '已按平台完成重写，请人工确认后再发布。',
      'originalScore': {
        'platformName': '小红书',
        'total': 72,
        'dimensions': [
          {'name': '套话密度', 'score': 16, 'max': 20, 'suggestion': '保持具体事实和场景。'},
        ],
      },
      'variants': [
        {'platformName': '小红书', 'title': '手冲咖啡先看水温', 'body': '【本内容由 AI 生成】\n先说体验。'},
      ],
    };
  }
}

void main() {
  testWidgets('生成内容后可以做去 AI 味重写，并看到中文说明', (tester) async {
    tester.view.physicalSize = const Size(800, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_PackApi())],
      child: const MaterialApp(home: Scaffold(body: CreateScreen())),
    ));
    await tester.enterText(find.byType(TextField).first, '手冲咖啡入门');
    await tester.tap(find.text('一键生成多端内容'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('一键去 AI 味重写'), findsOneWidget);
    expect(find.text('查看平台原生语感评分'), findsOneWidget);
    expect(find.text('生成发布前体检报告'), findsOneWidget);
    await tester.tap(find.text('一键去 AI 味重写'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.textContaining('已按平台完成重写'), findsOneWidget);
    expect(find.textContaining('【本内容由 AI 生成】'), findsWidgets);
    expect(find.textContaining('CN-'), findsNothing);
  });
}
