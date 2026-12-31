import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/data/workspace_models.dart';
import 'package:contentflow_cn/features/assets/drafts_view.dart';
import 'package:contentflow_cn/features/viral_lab/viral_lab_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _DraftApi extends ApiClient {
  _DraftApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  List<ContentDraft> drafts = [
    ContentDraft(id: 'old', title: '旧草稿', body: '旧内容', source: 'manual', status: 'draft', createdAt: DateTime(2026, 12, 1)),
  ];

  @override
  Future<ViralLabCapability> getViralLabCapabilities() async => ViralLabCapability.fromJson({
        'engineLabel': '规则引擎离线分析',
        'platforms': [
          {'id': 'xhs', 'label': '小红书图文'},
          {'id': 'douyin', 'label': '抖音口播'},
        ],
      });

  @override
  Future<ViralLabSources> getViralLabSources() async => const ViralLabSources(contents: [], published: []);

  @override
  Future<List<ViralDiagnosis>> listViralLabReports() async => [];

  @override
  Future<ViralDiagnosis> diagnoseViralLab({String? contentId, String? publishTaskId, String? title, String? body}) async {
    return ViralDiagnosis.fromJson({
      'id': 'd1',
      'title': title ?? '台灯怎么选',
      'report': {
        'overallScore': 76,
        'radar': [
          {'axis': '开头', 'score': 70},
          {'axis': '标题', 'score': 80},
          {'axis': '结构', 'score': 74},
          {'axis': '适配', 'score': 82},
          {'axis': '潜力', 'score': 76},
        ],
      },
    });
  }

  @override
  Future<ViralReplicaResult> replicaViralLab(String id, List<String> platforms) async {
    drafts = [
      ContentDraft(id: 'new', title: '复刻后的台灯草稿', body: '新内容', source: 'ai', status: 'draft', createdAt: DateTime(2026, 12, 31)),
      ...drafts,
    ];
    return ViralReplicaResult.fromJson({
      'drafts': [
        {'contentId': 'new', 'platform': 'xhs', 'platformLabel': '小红书图文', 'title': '复刻后的台灯草稿'},
      ],
      'notice': '复刻结果已写入内容库草稿箱。',
    });
  }

  @override
  Future<List<ContentDraft>> getContentDrafts() async => drafts;
}

void main() {
  test('雷达短标签使用开头、标题、结构、适配、潜力', () {
    expect(radarShortLabel('开头吸引'), '开头');
    expect(radarShortLabel('平台适配'), '适配');
    expect(radarShortLabel('综合潜力'), '潜力');
  });

  testWidgets('复刻成功后查看草稿箱立刻看到新草稿', (tester) async {
    tester.view.physicalSize = const Size(420, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final api = _DraftApi();
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(api)],
      child: MaterialApp(
        home: Consumer(builder: (context, ref, _) {
          return Scaffold(
            body: Column(
              children: [
                TextButton(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ViralLabScreen())),
                  child: const Text('打开实验室'),
                ),
                const Expanded(child: DraftsView()),
              ],
            ),
          );
        }),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('旧草稿'), findsOneWidget);

    await tester.tap(find.text('打开实验室'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('viral-title')), '台灯怎么选');
    await tester.enterText(find.byKey(const ValueKey('viral-body')), '先说结论，再讲三个挑选步骤。');
    await tester.tap(find.byKey(const ValueKey('viral-diagnose')));
    await tester.pumpAndSettle();
    expect(find.byType(CustomPaint), findsWidgets);

    await tester.ensureVisible(find.byKey(const ValueKey('viral-replica')));
    await tester.tap(find.byKey(const ValueKey('viral-replica')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const ValueKey('viral-open-drafts')));
    await tester.tap(find.byKey(const ValueKey('viral-open-drafts')));
    await tester.pumpAndSettle();

    expect(find.text('复刻后的台灯草稿'), findsOneWidget);
  });
}
