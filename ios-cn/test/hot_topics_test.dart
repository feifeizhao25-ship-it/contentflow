import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/insights/hot_topics_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _HotApi extends ApiClient {
  _HotApi(this.payload) : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');
  final Map<String, dynamic> payload;
  @override
  Future<Map<String, dynamic>> getHotList() async => payload;
}

void main() {
  test('空榜只保留说明，不编热度', () {
    final view = HotListView.parse({'available': false, 'topics': [], 'message': kHotMissing});
    expect(view.topics, isEmpty);
    expect(view.message, contains('不编造热度'));
  });

  testWidgets('未接入时页面是空状态（非真机）', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_HotApi({'available': false, 'topics': [], 'message': kHotMissing}))],
      child: const MaterialApp(home: HotTopicsPage()),
    ));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const ValueKey('hot-empty')), findsOneWidget);
    expect(find.textContaining('%'), findsNothing);
  });
}
