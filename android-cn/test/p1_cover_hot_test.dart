import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/cover_quote_panel.dart';
import 'package:contentflow_cn/features/hot/hot_topics_screen.dart';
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

class _Api extends ApiClient {
  _Api() : super(TokenStorage(store: _Store()), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<({List<Map<String, dynamic>> topics, String message})> getHotList({String platform = 'xhs'}) async {
    return (topics: <Map<String, dynamic>>[], message: '待签约接入授权热点源');
  }

  @override
  Future<List<Map<String, dynamic>>> getTopicIdeas() async => const [];
}

void main() {
  testWidgets('封面入口说明本地回退和人工智能生成标注', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: MaterialApp(home: Scaffold(body: CoverQuotePanel(topic: '冬天室温')))));
    expect(find.text('封面与金句轮播'), findsOneWidget);
    expect(find.textContaining('AI 生成'), findsWidgets);
    expect(find.textContaining('占位图'), findsOneWidget);
    expect(find.text('生成平台封面'), findsOneWidget);
    expect(find.text('生成金句轮播'), findsOneWidget);
  });

  testWidgets('热点页在没有授权源时展示待签约空态和手动录入', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_Api())],
      child: const MaterialApp(home: HotTopicsScreen()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.textContaining('待签约接入授权热点源'), findsWidgets);
    expect(find.text('手动录入热点或行业选题'), findsOneWidget);
    expect(find.text('保存手动选题'), findsOneWidget);
  });
}
