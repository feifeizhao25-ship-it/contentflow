import 'package:contentflow_cn/core/asset_display.dart';
import 'package:contentflow_cn/core/plan_names.dart';
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/compliance/compliance_library_screen.dart';
import 'package:contentflow_cn/features/create/image_recognize_screen.dart';
import 'package:contentflow_cn/features/phase1/phase1_hub.dart';
import 'package:contentflow_cn/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeApi extends ApiClient {
  _FakeApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<Map<String, dynamic>> getCompliancePack() async => {
        'packId': 'general',
        'packs': [
          {'id': 'general', 'name': '通用'},
        ],
      };

  @override
  Future<Map<String, dynamic>> getRoiBoard() async => {'available': false, 'notice': '还没有回填的平台数据。'};

  @override
  Future<Map<String, dynamic>> getNextTopics() async => {'available': false, 'notice': ''};

  @override
  Future<Map<String, dynamic>> listComplianceWords() async => {'words': <dynamic>[]};

  @override
  Future<Map<String, dynamic>> listComplianceArchives({String? q, String? status, String? platform}) async => {
        'rows': <dynamic>[],
        'notice': '这段时间没有符合条件的合规记录。',
      };

  @override
  Future<Map<String, dynamic>> recognizeImageStatus() async => {
        'available': true,
        'notice': '可拍摄或从相册选择图片，识别画面内容并给出可写主题。',
      };
}

Widget _scope(Widget home) => ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_FakeApi())],
      child: MaterialApp(home: home),
    );

void main() {
  test('英文文件名素材改成中文类型名', () {
    final asset = Asset(
      id: '1',
      type: AssetType.image,
      url: 'https://example.invalid/a.png',
      name: 'upload_small.png',
      uploadedAt: DateTime(2026, 12, 21),
    );
    expect(friendlyAssetName(asset), '图片素材');
    expect(chinaPlanName('creator'), '创作者');
    expect(chinaPlanName('pro'), '专业版');
  });

  testWidgets('国内版启用中文材质本地化', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final preferences = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [sharedPreferencesProvider.overrideWithValue(preferences)],
        child: const ContentFlowApp(),
      ),
    );
    await tester.pump();
    final app = tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(app.locale, const Locale('zh', 'CN'));
    expect(app.localizationsDelegates, contains(GlobalMaterialLocalizations.delegate));
  });

  testWidgets('分发与复盘页提示只能回填已发布任务', (tester) async {
    tester.view.physicalSize = const Size(420, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_scope(const Phase1HubScreen()));
    await tester.pumpAndSettle();
    expect(find.text('合规档案与自定义词库'), findsOneWidget);
    expect(find.text('仅支持对已标记发布的任务回填指标。待手动发布的任务需要先确认已经发出。'), findsOneWidget);
  });

  testWidgets('合规词库空状态是中文', (tester) async {
    await tester.pumpWidget(_scope(const ComplianceLibraryScreen()));
    await tester.pumpAndSettle();
    expect(find.text('合规档案与词库'), findsOneWidget);
    expect(find.text('还没有自定义词语。'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('这段时间没有符合条件的合规记录。'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('这段时间没有符合条件的合规记录。'), findsOneWidget);
  });

  testWidgets('拍照识别页有拍照和相册入口', (tester) async {
    await tester.pumpWidget(_scope(const ImageRecognizeScreen()));
    await tester.pumpAndSettle();
    expect(find.text('拍照识别'), findsWidgets);
    expect(find.text('从相册识别'), findsOneWidget);
    expect(find.textContaining('不会调用识别模型'), findsOneWidget);
  });
}
