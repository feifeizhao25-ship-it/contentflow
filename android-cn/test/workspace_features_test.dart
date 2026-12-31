import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/data/workspace_models.dart';
import 'package:contentflow_cn/features/inbox/inbox_screen.dart';
import 'package:contentflow_cn/features/invoice/invoice_admin_screen.dart';
import 'package:contentflow_cn/features/invoice/invoice_screen.dart';
import 'package:contentflow_cn/features/team/team_board_screen.dart';
import 'package:contentflow_cn/features/viral_lab/viral_lab_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeApi extends ApiClient {
  _FakeApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  ViralLabCapability capability = ViralLabCapability.fromJson({
    'modelConfigured': false,
    'engineLabel': '规则引擎离线分析',
    'notice': '当前未配置外部付费大模型，诊断和复刻走规则引擎离线分析，不产生模型费用。',
    'dailyCapCny': 10,
    'platforms': [
      {'id': 'xhs', 'label': '小红书图文'},
      {'id': 'douyin', 'label': '抖音口播'},
    ],
  });
  ViralLabSources sources = const ViralLabSources(contents: [], published: []);
  List<ViralDiagnosis> reports = [];
  Object? diagnoseError;
  Object? replicaError;
  int diagnoseCalls = 0;
  int replicaCalls = 0;
  List<String> lastPlatforms = const [];

  InboxBoard inbox = InboxBoard.fromJson({
    'available': false,
    'emptyNotice': '还没有导入任何评论或私信。请上传表格，或由浏览器助手、桌面矩阵助手同步你主动采集的互动。这里不会展示示例评论。',
    'notice': kInboxAutoSendRefusal,
    'total': 0,
    'unread': 0,
    'pending': 0,
    'highIntent': 0,
    'items': [],
  });
  int sendCalls = 0;
  int draftCalls = 0;
  int saveDraftCalls = 0;
  String lastSavedDraft = '';

  TeamBoard board = TeamBoard.fromJson({
    'available': false,
    'days': 30,
    'windowLabel': '近 30 天',
    'notice': '近 30 天还没有可汇总的产出。请先创作内容、登记发布，或导入平台数据和互动记录。',
    'totals': {'drafts': 0, 'published': 0, 'views': 0, 'likes': 0, 'comments': 0, 'saves': 0, 'highIntentConverted': 0, 'complianceBlocked': 0, 'pendingReview': 0},
    'platforms': [],
    'members': [],
  });
  Object? boardError;
  int lastDays = 30;

  User user = User(id: 'u', name: '小林', plan: 'pro', role: 'owner', apiUsage: 0, apiLimit: 1000, storageUsage: 0, storageLimit: 500);
  InvoiceOrderList orders = const InvoiceOrderList(orders: [], empty: true);
  Object? invoiceError;
  int applyCalls = 0;
  AdminInvoiceList admin = const AdminInvoiceList(items: [], pending: 0, issued: 0, rejected: 0, total: 0);
  Object? adminError;

  @override
  Future<User> getUser() async => user;

  @override
  Future<ViralLabCapability> getViralLabCapabilities() async => capability;

  @override
  Future<ViralLabSources> getViralLabSources() async => sources;

  @override
  Future<List<ViralDiagnosis>> listViralLabReports() async => reports;

  @override
  Future<ViralDiagnosis> getViralLabReport(String id) async => reports.firstWhere((item) => item.id == id);

  @override
  Future<ViralDiagnosis> diagnoseViralLab({String? contentId, String? publishTaskId, String? title, String? body}) async {
    diagnoseCalls++;
    if (diagnoseError != null) throw diagnoseError!;
    final report = ViralDiagnosis.fromJson({
      'id': 'd1',
      'title': title ?? '台灯怎么选',
      'body': body ?? '先说结论，再讲三个挑选步骤。',
      'engineLabel': '规则引擎离线分析',
      'report': {
        'overallScore': 76,
        'hookScore': 70,
        'titleScore': 80,
        'structureScore': 74,
        'engineLabel': '规则引擎离线分析',
        'dimensions': [
          {'label': '开头吸引', 'score': 70, 'comment': '前三秒可以更快给出结论'},
        ],
        'platformFit': [
          {'label': '小红书图文', 'score': 82, 'comment': '适合拆成步骤图'},
        ],
        'radar': [
          {'axis': '开头', 'score': 70},
          {'axis': '标题', 'score': 80},
          {'axis': '结构', 'score': 74},
        ],
        'actions': ['把结论放到第一句'],
        'compliance': {'risk_level': '低', 'suggestion': '发布前再核对一遍用语', 'disclaimer': '诊断结果仅供参考，发布前请人工确认。'},
      },
    });
    reports = [report, ...reports];
    return report;
  }

  @override
  Future<ViralReplicaResult> replicaViralLab(String id, List<String> platforms) async {
    replicaCalls++;
    lastPlatforms = platforms;
    if (replicaError != null) throw replicaError!;
    return ViralReplicaResult.fromJson({
      'drafts': [
        {'contentId': 'c1', 'platform': 'xhs', 'platformLabel': '小红书图文', 'title': '台灯怎么选'},
      ],
      'notice': '复刻结果已写入内容库草稿箱。请人工确认后再发布，系统不会自动发到任何平台。',
    });
  }

  @override
  Future<InboxBoard> listInbox({String platform = '', String status = '', String kind = '', String intent = ''}) async => inbox;

  @override
  Future<String> importInboxCsv(String csv) async => '导入完成';

  @override
  Future<void> refuseInboxAutoSend() async {
    sendCalls++;
    throw ApiException(kInboxAutoSendRefusal, statusCode: 400);
  }

  @override
  Future<InboxItem> markInboxRead(String id) async => inbox.items.first;

  @override
  Future<InboxItem> markInboxIntent(String id, String intent) async => inbox.items.first;

  @override
  Future<InboxItem> archiveInbox(String id) async => inbox.items.first;

  @override
  Future<InboxReplyDraft> createInboxReplyDraft(String id) async {
    draftCalls++;
    return InboxReplyDraft.fromJson({
      'draft': '感谢你的留言。我们已看到这条互动。',
      'disclaimer': '草稿只供复制回填。',
      'notices': ['多端燕不会代发评论或私信。'],
      'sendBlocked': true,
      'sendNotice': kInboxAutoSendRefusal,
    });
  }

  @override
  Future<InboxReplyDraft> saveInboxReplyDraft(String id, String draft) async {
    saveDraftCalls++;
    lastSavedDraft = draft;
    return InboxReplyDraft.fromJson({
      'draft': draft,
      'sendBlocked': true,
      'sendNotice': kInboxAutoSendRefusal,
    });
  }

  @override
  Future<String> markInboxCopied(String id) async => '草稿已复制。请到对应平台人工粘贴并确认后再发出。';

  @override
  Future<InboxItem> markInboxReplied(String id) async => inbox.items.first;

  @override
  Future<TeamBoard> getTeamBoard(int days) async {
    lastDays = days;
    if (boardError != null) throw boardError!;
    return board;
  }

  @override
  Future<InvoiceOrderList> listInvoiceOrders() async {
    if (invoiceError != null) throw invoiceError!;
    return orders;
  }

  @override
  Future<InvoiceOrder> applyInvoice(String orderNo, Map<String, dynamic> body) async {
    applyCalls++;
    if (applyCalls > 1) {
      throw ApiException('该订单的开票申请正在审核中，请勿重复提交', statusCode: 400);
    }
    return InvoiceOrder.fromJson({
      'order_no': orderNo,
      'product_name': '专业版',
      'amount': 99,
      'status': 'paid',
      'invoice_status': 'pending',
      'invoice_status_label': '审核中',
      'can_apply': false,
    });
  }

  @override
  Future<AdminInvoiceList> listAdminInvoices({String status = 'pending'}) async {
    if (adminError != null) throw adminError!;
    return admin;
  }

  @override
  Future<AdminInvoiceRow> issueAdminInvoice(String orderNo, {required String invoiceNumber, String? invoicePdfUrl}) async {
    return admin.items.first;
  }

  @override
  Future<AdminInvoiceRow> rejectAdminInvoice(String orderNo, {required String rejectReason}) async {
    return admin.items.first;
  }
}

Future<void> _pump(WidgetTester tester, Widget home, _FakeApi api) async {
  tester.view.physicalSize = const Size(900, 2800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [apiClientProvider.overrideWithValue(api)],
    child: MaterialApp(home: home),
  ));
  await tester.pumpAndSettle();
}

void main() {
  test('诊断报告只采用服务端分数，不补示例', () {
    final report = ViralDiagnosis.fromJson({
      'id': 'd1',
      'title': '台灯',
      'report': {'overallScore': 61, 'dimensions': [], 'actions': []},
    });
    expect(report.overallScore, 61);
    expect(report.dimensions, isEmpty);
    expect(ViralLabSources.fromJson({}).contents, isEmpty);
  });

  test('开票表单校验税号、邮箱和企业抬头', () {
    expect(
      invoiceFormError(titleType: 'enterprise', title: '示例公司', taxId: '', invoiceType: 'electronic_general', email: 'a@b.cn'),
      '企业抬头必须填写纳税人识别号',
    );
    expect(
      invoiceFormError(titleType: 'personal', title: '张三', taxId: '', invoiceType: 'electronic_general', email: 'bad'),
      '请填写有效的接收邮箱',
    );
    expect(
      invoiceFormError(titleType: 'enterprise', title: '示例公司', taxId: '91310000MA1K00000X', invoiceType: 'electronic_general', email: 'finance@example.cn'),
      isNull,
    );
  });

  test('用户角色决定能否管理开票', () {
    expect(User.fromJson({'id': 'u', 'name': '甲', 'role': 'admin'}).canManageWorkspace, isTrue);
    expect(User.fromJson({'id': 'u', 'name': '甲', 'role': 'member'}).canManageWorkspace, isFalse);
  });

  testWidgets('爆款实验室空记录可诊断，成本上限显示中文拦截', (tester) async {
    final api = _FakeApi();
    await _pump(tester, const ViralLabScreen(), api);
    expect(find.text('还没有诊断记录'), findsOneWidget);
    expect(find.textContaining('不会自动发布'), findsOneWidget);

    await tester.enterText(find.byKey(const ValueKey('viral-title')), '台灯怎么选');
    await tester.enterText(find.byKey(const ValueKey('viral-body')), '先说结论，再讲三个挑选步骤，适合租房使用。');
    await tester.tap(find.byKey(const ValueKey('viral-diagnose')));
    await tester.pumpAndSettle();
    expect(api.diagnoseCalls, 1);
    expect(find.textContaining('综合潜力'), findsWidgets);
    expect(find.textContaining('把结论放到第一句'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const ValueKey('viral-replica')));
    await tester.tap(find.byKey(const ValueKey('viral-replica')));
    await tester.pumpAndSettle();
    expect(api.replicaCalls, 1);
    expect(find.text('查看草稿箱'), findsOneWidget);

    api.diagnoseError = ApiException(kViralLabQuotaMessage, statusCode: 402);
    await tester.tap(find.byKey(const ValueKey('viral-diagnose')));
    await tester.pumpAndSettle();
    expect(find.text(kViralLabQuotaMessage), findsOneWidget);
    expect(find.textContaining('VIRAL_LAB'), findsNothing);
  });

  testWidgets('收件箱空状态、草稿保存，且没有自动外发按钮', (tester) async {
    final api = _FakeApi();
    await _pump(tester, const InboxScreen(), api);
    expect(find.text('还没有互动记录'), findsOneWidget);
    expect(find.byKey(const ValueKey('inbox-no-autosend')), findsOneWidget);
    expect(find.text('发送'), findsNothing);
    expect(find.text('自动发送'), findsNothing);

    api.inbox = InboxBoard.fromJson({
      'available': true,
      'total': 1,
      'unread': 1,
      'pending': 0,
      'highIntent': 0,
      'items': [
        {
          'id': 'm1',
          'platform': 'xhs',
          'platformName': '小红书',
          'kind': 'comment',
          'kindLabel': '评论',
          'status': 'unread',
          'statusLabel': '未读',
          'intent': 'normal',
          'intentLabel': '普通互动',
          'authorName': '阿宁',
          'body': '这盏灯适合租房吗？',
        },
      ],
    });
    await tester.pumpWidget(const SizedBox.shrink());
    await _pump(tester, const InboxScreen(), api);
    expect(find.text('阿宁'), findsOneWidget);
    await tester.ensureVisible(find.text('阿宁'));
    await tester.tap(find.text('阿宁'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('inbox-detail-no-autosend')), findsOneWidget);
    expect(find.text('发送'), findsNothing);
    await tester.tap(find.byKey(const ValueKey('inbox-draft')));
    await tester.pumpAndSettle();
    expect(api.draftCalls, 1);
    await tester.enterText(find.byKey(const ValueKey('inbox-draft-editor')), '感谢留言，这盏灯适合租房。');
    await tester.tap(find.byKey(const ValueKey('inbox-save-draft')));
    await tester.pumpAndSettle();
    expect(api.saveDraftCalls, 1);
    expect(api.lastSavedDraft, '感谢留言，这盏灯适合租房。');
    expect(api.sendCalls, 0);
  });

  testWidgets('团队看板空状态显示零，越权时给出权限说明', (tester) async {
    final api = _FakeApi()..user = User(id: 'u', name: '小林', plan: 'pro', role: 'member', apiUsage: 0, apiLimit: 1000, storageUsage: 0, storageLimit: 500);
    await _pump(tester, const TeamBoardScreen(), api);
    expect(find.text('还没有可汇总的产出'), findsOneWidget);
    expect(find.text('0'), findsWidgets);
    expect(find.textContaining('成员'), findsWidgets);

    await tester.tap(find.text('近 7 天'));
    await tester.pumpAndSettle();
    expect(api.lastDays, 7);

    api.boardError = ApiException('当前账号无权查看这个工作区的产出看板', statusCode: 403);
    await tester.tap(find.text('近 30 天'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('team-error')), findsOneWidget);
    expect(find.textContaining('无权'), findsOneWidget);
  });

  testWidgets('开票空状态、驳回后可重提，成员看到权限提示', (tester) async {
    final api = _FakeApi();
    await _pump(tester, const InvoiceScreen(), api);
    expect(find.text('暂无已支付订单'), findsOneWidget);

    api.orders = InvoiceOrderList.fromJson({
      'empty': false,
      'orders': [
        {
          'order_no': 'CF-PAID-1',
          'product_name': '专业版',
          'amount': 99,
          'status': 'paid',
          'invoice_status': 'rejected',
          'invoice_status_label': '已驳回',
          'can_apply': true,
          'invoice_info': {'title': '示例公司', 'reject_reason': '税号与抬头不一致', 'email': 'finance@example.cn'},
        },
      ],
    });
    await tester.pumpWidget(const SizedBox.shrink());
    await _pump(tester, const InvoiceScreen(), api);
    expect(find.textContaining('税号与抬头不一致'), findsOneWidget);
    await tester.ensureVisible(find.text('重新提交'));
    await tester.tap(find.text('重新提交'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('invoice-title')), '示例公司');
    await tester.enterText(find.byKey(const ValueKey('invoice-tax')), '91310000MA1K00000X');
    await tester.enterText(find.byKey(const ValueKey('invoice-email')), 'finance@example.cn');
    await tester.ensureVisible(find.byKey(const ValueKey('invoice-submit')));
    await tester.tap(find.byKey(const ValueKey('invoice-submit')));
    await tester.pumpAndSettle();
    expect(api.applyCalls, 1);

    api.invoiceError = ApiException('仅工作区所有者或管理员可以申请发票', statusCode: 403);
    await tester.pumpWidget(const SizedBox.shrink());
    await _pump(tester, const InvoiceScreen(), api);
    expect(find.textContaining('所有者或管理员'), findsOneWidget);
  });

  testWidgets('开票审核只处理当前列表，成员越权被拒绝', (tester) async {
    final api = _FakeApi()
      ..admin = AdminInvoiceList.fromJson({
        'total': 1,
        'counts': {'pending': 1, 'issued': 0, 'rejected': 0},
        'items': [
          {
            'order_no': 'CF-PAID-1',
            'tenant_name': '小林工作室',
            'product_name': '专业版',
            'amount': 99,
            'invoice_status': 'pending',
            'invoice_status_label': '审核中',
            'invoice_info': {'title': '示例公司', 'tax_id': '91310000MA1K00000X', 'email': 'finance@example.cn'},
          },
        ],
      });
    await _pump(tester, const InvoiceAdminScreen(), api);
    expect(find.textContaining('只显示当前工作区'), findsOneWidget);
    expect(find.text('示例公司'), findsOneWidget);
    expect(find.text('开具'), findsOneWidget);

    api.adminError = ApiException('没有访问权限。只有工作区所有者或管理员可以处理开票申请。', statusCode: 403);
    await tester.tap(find.text('已开具'));
    await tester.pumpAndSettle();
    expect(find.textContaining('没有访问权限'), findsOneWidget);
  });
}
