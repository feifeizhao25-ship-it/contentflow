import 'package:contentflow_global/core/providers.dart';
import 'package:contentflow_global/data/api_client.dart';
import 'package:contentflow_global/data/token_storage.dart';
import 'package:contentflow_global/features/insights/hot_topics_page.dart';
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
  test('an empty list keeps the reason and invents no score', () {
    final view = HotListView.parse({'available': false, 'topics': [], 'message': kHotMissing});
    expect(view.topics, isEmpty);
    expect(view.message, contains('Nothing is invented'));
  });

  testWidgets('the page stays empty when no source is connected (not a device)', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_HotApi({'available': false, 'topics': [], 'message': kHotMissing}))],
      child: const MaterialApp(home: HotTopicsPage()),
    ));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const ValueKey('hot-empty')), findsOneWidget);
  });
}
