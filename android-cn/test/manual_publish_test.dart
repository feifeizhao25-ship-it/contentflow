import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/create/create_screen.dart';
import 'package:contentflow_cn/features/publish/manual_schedule.dart';
import 'package:contentflow_cn/features/today/today_screen.dart';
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

  String? retryMessage;
  int confirmed = 0;
  List<String>? scheduledPlatforms;
  DateTime? scheduledAt;

  @override
  Future<ContentPack> generateContentPack({
    required String topic,
    int titleCount = 5,
    List<String>? platforms,
    List<String>? avoidTerms,
  }) async {
    return ContentPack.fromJson({
      'topic': topic,
      'titles': ['干净标题'],
      'hooks': ['先把灯打开'],
      'script': '正文',
      'hashtags': ['#巡检'],
      'compliance': {'level': 'clear', 'mode': 'conservative'},
      'sources_status': 'review_required',
      'sources_note': '合规规则资料需要人工复核',
      'title_compliance': [
        {'title': '干净标题', 'statusLabel': '未发现'},
      ],
    });
  }

  @override
  Future<String> saveContentPack(ContentPack pack) async => 'content-9';

  @override
  Future<void> createManualTasks({
    required String contentId,
    required List<String> platforms,
    DateTime? scheduledAt,
  }) async {
    scheduledPlatforms = platforms;
    this.scheduledAt = scheduledAt;
  }

  @override
  Future<bool> retryPublish(String scheduleId) async {
    if (retryMessage != null) throw ApiException(retryMessage!, statusCode: 400);
    return true;
  }

  @override
  Future<ManualKit> getManualKit(String taskId) async {
    return const ManualKit(
      title: '巡检标题',
      body: '巡检正文',
      hashtags: ['#巡检', '#班组'],
      guide: '自己到抖音发布。这是人工确认发布，不是自动发布。',
      platformName: '抖音',
    );
  }

  String? lastPostUrl;

  @override
  Future<void> confirmManualPublished(String taskId, {String? postUrl}) async {
    confirmed += 1;
    lastPostUrl = postUrl;
  }

  @override
  Future<Map<String, dynamic>> prePublishReport({required String text, String? title, String platform = 'xhs'}) async {
    return {'overall': '可人工确认', 'disclaimer': '所有平台仍需人工确认后由你亲自发布。', 'items': []};
  }
}

Schedule _manual() => Schedule.fromJson({
  'id': 'task-1',
  'status': 'manual_pending',
  'scheduled_at': null,
  'content': {'title': '巡检稿', 'body': '先说结论。'},
  'platform_account': {'platform': ''},
  'platform_content': {'platform': 'douyin', 'body': '先说结论。', 'hashtags': ['#巡检']},
});

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('发布任务优先读账号平台，空了再读内容平台；未排期保持空', () {
    final fromContent = _manual();
    expect(fromContent.platform, 'douyin');
    expect(fromContent.status, ScheduleStatus.manualPending);
    expect(fromContent.statusText, '待手动发布');
    expect(fromContent.publishTime, isNull);
    expect(scheduleWhen(null), '未排期/随时可发');

    final fromAccount = Schedule.fromJson({
      'id': 'task-2',
      'status': 'manual_done',
      'scheduled_at': '2026-12-17T09:30:00Z',
      'platform': 'weibo',
      'platform_account': {'platform': 'xhs'},
      'platform_content': {'platform': 'douyin'},
    });
    expect(fromAccount.platform, 'xhs');
    expect(fromAccount.status, ScheduleStatus.manualDone);
    expect(fromAccount.statusText, '已手动发布');
    expect(fromAccount.publishTime, isNotNull);

    final topLevel = Schedule.fromJson({
      'id': 'task-3',
      'status': 'failed',
      'platform': 'bilibili',
    });
    expect(topLevel.platform, 'bilibili');
    expect(topLevel.publishTime, isNull);
  });

  test('成功生成也解析合规结论和资料状态', () {
    final pack = ContentPack.fromJson({
      'titles': ['标题'],
      'compliance': {'level': 'clear', 'mode': 'normal'},
      'sources_status': 'verified',
      'title_compliance': [
        {'title': '标题', 'statusLabel': '未发现'},
      ],
    });
    expect(pack.complianceBanner, '合规通过');
    expect(pack.titleChecks.single.statusLabel, '未发现');
    final conservative = ContentPack.fromJson({
      'compliance': {'level': 'clear'},
      'sources_status': 'review_required',
    });
    expect(conservative.complianceBanner, '规则库待人工复核，当前为保守模式');
  });

  testWidgets('创作结果展示合规结论，并可以打开人工确认排期', (tester) async {
    tester.view.physicalSize = const Size(390, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = _Api();
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(api)],
      child: const MaterialApp(home: CreateScreen()),
    ));
    await tester.enterText(find.byType(TextField).first, '巡检');
    await tester.tap(find.text('一键生成多端内容'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byKey(const ValueKey('compliance-banner')), findsOneWidget);
    expect(find.text('规则库待人工复核，当前为保守模式'), findsOneWidget);
    await tester.ensureVisible(find.byKey(const ValueKey('open-manual-schedule')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('open-manual-schedule')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const ValueKey('manual-schedule-notice')), findsOneWidget);
    expect(find.textContaining('不是全平台一键自动发布'), findsOneWidget);
    expect(find.text('公众号'), findsWidgets);
    await tester.tap(find.byKey(const ValueKey('schedule-xhs')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('manual-schedule-submit')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(api.scheduledPlatforms, containsAll(['douyin', 'xhs']));
    expect(api.scheduledAt, isNull);
    expect(find.textContaining('已加入人工确认发布排期'), findsOneWidget);
  });

  testWidgets('今日任务显示平台、未排期，并能确认手动发布', (tester) async {
    tester.view.physicalSize = const Size(390, 3200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = _Api();
    await tester.pumpWidget(ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(api),
        todaySchedulesProvider.overrideWith((ref) async => [_manual()]),
      ],
      child: const MaterialApp(home: TodayScreen()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('抖音'), findsWidgets);
    expect(find.text('其他平台'), findsNothing);
    expect(find.text('未排期/随时可发'), findsOneWidget);
    expect(find.text('待手动发布'), findsWidgets);
    expect(find.text('待确认'), findsNothing);
    await tester.ensureVisible(find.byKey(const ValueKey('manual-kit-task-1')));
    await tester.tap(find.byKey(const ValueKey('manual-kit-task-1')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.textContaining('人工发布素材'), findsWidgets);
    expect(find.text('巡检标题'), findsOneWidget);
    expect(find.text('一键复制标题、正文和标签'), findsOneWidget);
    expect(find.textContaining('不是自动发布'), findsWidgets);
    Navigator.of(tester.element(find.text('巡检标题'))).pop();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.ensureVisible(find.byKey(const ValueKey('manual-done-task-1')));
    await tester.tap(find.byKey(const ValueKey('manual-done-task-1')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('人工确认发布'), findsOneWidget);
    expect(find.textContaining('体检结论'), findsWidgets);
    final sheetScroll = find.descendant(of: find.byKey(const ValueKey('manual-confirm-scroll')), matching: find.byType(Scrollable)).first;
    await tester.scrollUntilVisible(find.byKey(const ValueKey('manual-ai-check')), 240, scrollable: sheetScroll);
    await tester.tap(find.byKey(const ValueKey('manual-ai-check')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const ValueKey('manual-published-check')), 240, scrollable: sheetScroll);
    await tester.tap(find.byKey(const ValueKey('manual-published-check')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const ValueKey('manual-post-url')), 240, scrollable: sheetScroll);
    await tester.enterText(find.byKey(const ValueKey('manual-post-url')), 'https://example.com/post/1');
    await tester.scrollUntilVisible(find.byKey(const ValueKey('manual-confirm-submit')), 240, scrollable: sheetScroll);
    await tester.tap(find.byKey(const ValueKey('manual-confirm-submit')));
    await tester.pump();
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(api.confirmed, 1);
    expect(api.lastPostUrl, 'https://example.com/post/1');
    expect(find.textContaining('已记录为手动发布'), findsOneWidget);
  });

  testWidgets('修复重试失败时展示中文原因，不指向内容库发布按钮', (tester) async {
    tester.view.physicalSize = const Size(390, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = _Api()..retryMessage = '可以取消这条任务，到内容库点「发布」重新创建';
    final failed = Schedule.fromJson({
      'id': 'task-f',
      'status': 'failed',
      'platform_content': {'platform': 'xhs'},
      'error_message': '发布失败',
    });
    await tester.pumpWidget(ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(api),
        todaySchedulesProvider.overrideWith((ref) async => [failed]),
      ],
      child: const MaterialApp(home: TodayScreen()),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('小红书'), findsWidgets);
    await tester.ensureVisible(find.byKey(const ValueKey('retry-task-f')));
    await tester.tap(find.byKey(const ValueKey('retry-task-f')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.textContaining('加入发布排期（人工确认）'), findsOneWidget);
    expect(find.textContaining('到内容库点「发布」'), findsNothing);
  });
}
