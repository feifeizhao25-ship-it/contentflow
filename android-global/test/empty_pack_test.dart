// When the server returns an empty content pack (no titles, hooks, script or hashtags) the app must not
// say "Content pack ready" (it used to show "0 titles"), must not offer "Save to content pack",
// and must show a clear, retryable message. Same class of fix as contentflow #189 (android-cn / ios-cn).
import 'package:contentflow_global/core/providers.dart';
import 'package:contentflow_global/data/api_client.dart';
import 'package:contentflow_global/data/models.dart';
import 'package:contentflow_global/data/token_storage.dart';
import 'package:contentflow_global/features/create/create_screen.dart';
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
    String? targetMarket,
    String? material,
    List<String>? platforms,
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
  await tester.enterText(find.byType(TextField).first, 'winter skincare');
  await tester.tap(find.text('Generate content pack'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
}

final _cjk = RegExp(r'[\u4e00-\u9fff]');

void main() {
  testWidgets('empty pack: no "Content pack ready", clear English message, cannot be saved', (tester) async {
    final api = _Api({'topic': 'winter skincare'});
    await _generate(tester, api);
    expect(api.calls, 1);
    expect(find.text('Content pack ready'), findsNothing);
    expect(find.textContaining('0 titles'), findsNothing);
    expect(find.text('Save to content pack'), findsNothing);
    expect(find.textContaining('Nothing was generated this time'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
    expect(_cjk.hasMatch(kEmptyPackMessage), isFalse);
  });

  testWidgets('blank-only titles and script also count as empty', (tester) async {
    final api = _Api({'topic': 'winter skincare', 'titles': ['  '], 'script': ' \n ', 'hooks': <String>[], 'hashtags': <String>[]});
    await _generate(tester, api);
    expect(find.text('Content pack ready'), findsNothing);
    expect(find.textContaining('Nothing was generated this time'), findsOneWidget);
  });

  testWidgets('a pack with content is still shown as ready', (tester) async {
    final api = _Api({'topic': 'winter skincare', 'titles': ['3 steps for winter skin'], 'script': 'Script', 'hooks': <String>[], 'hashtags': <String>[]});
    await _generate(tester, api);
    expect(find.text('Content pack ready'), findsOneWidget);
    expect(find.textContaining('Nothing was generated this time'), findsNothing);
  });
}
