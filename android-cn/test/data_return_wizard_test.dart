import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/insights/data_return_wizard.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _GuideApi extends ApiClient {
  _GuideApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<Map<String, dynamic>> getReturnGuide() async => {
        'emptyNotice': '还没有回填的平台数据。下面三条路径都只导入真实指标，不会编造看板数字。',
        'paths': [
          {'id': 'csv', 'title': '下载标准表格并导入', 'status': '可用', 'detail': '请填写真实指标。', 'action': '先下载模板。'},
          {'id': 'extension', 'title': '浏览器助手采集指引', 'status': '需自行安装', 'detail': '助手不会代点发布。', 'action': '打开安装说明。'},
          {'id': 'wechat', 'title': '公众号应用编号与密钥配置', 'status': '待配置', 'detail': '尚未配置。', 'action': '继续人工回填。'},
        ],
      };

  @override
  Future<Map<String, dynamic>> getRoiBoard() async => {'available': false, 'notice': '还没有回填的平台数据。', 'platforms': []};
}

void main() {
  testWidgets('数据回流向导展示三条中文路径，空态不编造数字', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(_GuideApi())],
      child: const MaterialApp(home: Scaffold(body: SingleChildScrollView(child: DataReturnWizard()))),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('数据回流向导'), findsOneWidget);
    expect(find.textContaining('不会编造看板数字'), findsOneWidget);
    expect(find.textContaining('下载标准表格并导入'), findsOneWidget);
    expect(find.textContaining('浏览器助手采集指引'), findsOneWidget);
    expect(find.textContaining('公众号应用编号与密钥配置'), findsOneWidget);
    expect(find.textContaining('待配置'), findsOneWidget);
    expect(find.text('导入真实指标'), findsOneWidget);
    expect(find.textContaining('阅读或播放 0'), findsNothing);
  });
}
