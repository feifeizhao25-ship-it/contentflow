// 爆款实验室、互动收件箱、团队看板和开票接口的解析。
// 数字和状态只采用服务端返回值，缺字段时显示空或零，不编造示例。

int workspaceInt(Object? value) {
  if (value is int) return value;
  if (value is num) return value.round();
  return int.tryParse('${value ?? ''}') ?? 0;
}

double workspaceDouble(Object? value) {
  if (value is num) return value.toDouble();
  return double.tryParse('${value ?? ''}') ?? 0;
}

String workspaceText(Object? value) => (value ?? '').toString().trim();

Map<String, dynamic> workspaceMap(Object? value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  return <String, dynamic>{};
}

List<Map<String, dynamic>> workspaceMaps(Object? value) {
  if (value is! List) return const [];
  return [
    for (final item in value)
      if (item is Map) Map<String, dynamic>.from(item),
  ];
}

const String kViralLabQuotaMessage = '今日爆款诊断与复刻费用已达上限，请明天再试。';
const String kInboxAutoSendRefusal = '多端燕不会自动对外发送评论或私信。请先复制草稿，到对应平台人工确认后再发出，然后回到这里标记已回复。';

class ViralLabPlatformOption {
  final String id;
  final String label;
  const ViralLabPlatformOption({required this.id, required this.label});
}

class ViralLabCapability {
  final bool modelConfigured;
  final String engineLabel;
  final String notice;
  final double dailyCapCny;
  final List<ViralLabPlatformOption> platforms;

  const ViralLabCapability({
    required this.modelConfigured,
    required this.engineLabel,
    required this.notice,
    required this.dailyCapCny,
    required this.platforms,
  });

  factory ViralLabCapability.fromJson(Map<String, dynamic> json) {
    final platforms = workspaceMaps(json['platforms']);
    return ViralLabCapability(
      modelConfigured: json['modelConfigured'] == true,
      engineLabel: workspaceText(json['engineLabel']).isEmpty ? '规则引擎离线分析' : workspaceText(json['engineLabel']),
      notice: workspaceText(json['notice']),
      dailyCapCny: workspaceDouble(json['dailyCapCny']),
      platforms: platforms.isEmpty
          ? kDefaultViralPlatforms
          : [
              for (final item in platforms)
                ViralLabPlatformOption(
                  id: workspaceText(item['id']),
                  label: workspaceText(item['label']).isEmpty ? workspaceText(item['id']) : workspaceText(item['label']),
                ),
            ],
    );
  }
}

const List<ViralLabPlatformOption> kDefaultViralPlatforms = [
  ViralLabPlatformOption(id: 'xhs', label: '小红书图文'),
  ViralLabPlatformOption(id: 'douyin', label: '抖音口播'),
  ViralLabPlatformOption(id: 'wechat_mp', label: '公众号长文'),
  ViralLabPlatformOption(id: 'bilibili', label: 'B站脚本'),
  ViralLabPlatformOption(id: 'kuaishou', label: '快手短文案'),
  ViralLabPlatformOption(id: 'weixin', label: '视频号'),
  ViralLabPlatformOption(id: 'zhihu', label: '知乎回答'),
];

class ViralLabSource {
  final String id;
  final String title;
  final String body;
  final String platform;
  const ViralLabSource({required this.id, required this.title, required this.body, this.platform = ''});

  factory ViralLabSource.fromJson(Map<String, dynamic> json) {
    return ViralLabSource(
      id: workspaceText(json['id']),
      title: workspaceText(json['title']),
      body: workspaceText(json['body']),
      platform: workspaceText(json['platform']),
    );
  }
}

class ViralLabSources {
  final List<ViralLabSource> contents;
  final List<ViralLabSource> published;
  const ViralLabSources({required this.contents, required this.published});

  factory ViralLabSources.fromJson(Map<String, dynamic> json) {
    return ViralLabSources(
      contents: [for (final item in workspaceMaps(json['contents'])) ViralLabSource.fromJson(item)],
      published: [for (final item in workspaceMaps(json['published'])) ViralLabSource.fromJson(item)],
    );
  }
}

class ViralScoreRow {
  final String label;
  final int score;
  final String comment;
  const ViralScoreRow({required this.label, required this.score, required this.comment});
}

class ViralReplicaDraft {
  final String contentId;
  final String platform;
  final String platformLabel;
  final String title;
  const ViralReplicaDraft({
    required this.contentId,
    required this.platform,
    required this.platformLabel,
    required this.title,
  });

  factory ViralReplicaDraft.fromJson(Map<String, dynamic> json) {
    final platform = workspaceText(json['platform']);
    return ViralReplicaDraft(
      contentId: workspaceText(json['contentId'] ?? json['content_id']),
      platform: platform,
      platformLabel: workspaceText(json['platformLabel']).isEmpty ? viralPlatformLabel(platform) : workspaceText(json['platformLabel']),
      title: workspaceText(json['title']),
    );
  }
}

String viralPlatformLabel(String id) {
  for (final item in kDefaultViralPlatforms) {
    if (item.id == id) return item.label;
  }
  return '其他平台';
}

class ViralDiagnosis {
  final String id;
  final String title;
  final String body;
  final String engineLabel;
  final int overallScore;
  final int hookScore;
  final int titleScore;
  final int structureScore;
  final List<ViralScoreRow> dimensions;
  final List<ViralScoreRow> platformFit;
  final List<ViralScoreRow> radar;
  final List<String> actions;
  final String complianceSuggestion;
  final String complianceDisclaimer;
  final String riskLevel;
  final List<ViralReplicaDraft> replicas;

  const ViralDiagnosis({
    required this.id,
    required this.title,
    required this.body,
    required this.engineLabel,
    required this.overallScore,
    required this.hookScore,
    required this.titleScore,
    required this.structureScore,
    required this.dimensions,
    required this.platformFit,
    required this.radar,
    required this.actions,
    required this.complianceSuggestion,
    required this.complianceDisclaimer,
    required this.riskLevel,
    required this.replicas,
  });

  factory ViralDiagnosis.fromJson(Map<String, dynamic> json) {
    final report = workspaceMap(json['report']);
    final compliance = workspaceMap(report['compliance']);
    return ViralDiagnosis(
      id: workspaceText(json['id']),
      title: workspaceText(json['title']),
      body: workspaceText(json['body']),
      engineLabel: workspaceText(json['engineLabel'] ?? report['engineLabel']),
      overallScore: workspaceInt(report['overallScore']),
      hookScore: workspaceInt(report['hookScore']),
      titleScore: workspaceInt(report['titleScore']),
      structureScore: workspaceInt(report['structureScore']),
      dimensions: [
        for (final item in workspaceMaps(report['dimensions']))
          ViralScoreRow(
            label: workspaceText(item['label']),
            score: workspaceInt(item['score']),
            comment: workspaceText(item['comment']),
          ),
      ],
      platformFit: [
        for (final item in workspaceMaps(report['platformFit']))
          ViralScoreRow(
            label: workspaceText(item['label']),
            score: workspaceInt(item['score']),
            comment: workspaceText(item['comment']),
          ),
      ],
      radar: [
        for (final item in workspaceMaps(report['radar']))
          ViralScoreRow(
            label: workspaceText(item['axis']),
            score: workspaceInt(item['score']),
            comment: '',
          ),
      ],
      actions: [
        for (final item in (report['actions'] is List ? report['actions'] as List : const []))
          if (workspaceText(item).isNotEmpty) workspaceText(item),
      ],
      complianceSuggestion: workspaceText(compliance['suggestion']),
      complianceDisclaimer: workspaceText(compliance['disclaimer']),
      riskLevel: workspaceText(compliance['risk_level']),
      replicas: [for (final item in workspaceMaps(json['replicas'])) ViralReplicaDraft.fromJson(item)],
    );
  }
}

class ViralReplicaResult {
  final List<ViralReplicaDraft> drafts;
  final String notice;
  const ViralReplicaResult({required this.drafts, required this.notice});

  factory ViralReplicaResult.fromJson(Map<String, dynamic> json) {
    return ViralReplicaResult(
      drafts: [for (final item in workspaceMaps(json['drafts'])) ViralReplicaDraft.fromJson(item)],
      notice: workspaceText(json['notice']).isEmpty
          ? '复刻结果已写入内容库草稿箱。请人工确认后再发布，系统不会自动发到任何平台。'
          : workspaceText(json['notice']),
    );
  }
}

class InboxItem {
  final String id;
  final String platform;
  final String platformName;
  final String kind;
  final String kindLabel;
  final String status;
  final String statusLabel;
  final String intent;
  final String intentLabel;
  final String authorName;
  final String body;
  final String occurredAt;

  const InboxItem({
    required this.id,
    required this.platform,
    required this.platformName,
    required this.kind,
    required this.kindLabel,
    required this.status,
    required this.statusLabel,
    required this.intent,
    required this.intentLabel,
    required this.authorName,
    required this.body,
    required this.occurredAt,
  });

  factory InboxItem.fromJson(Map<String, dynamic> json) {
    return InboxItem(
      id: workspaceText(json['id']),
      platform: workspaceText(json['platform']),
      platformName: workspaceText(json['platformName']).isEmpty ? '其他平台' : workspaceText(json['platformName']),
      kind: workspaceText(json['kind']),
      kindLabel: workspaceText(json['kindLabel']).isEmpty ? '互动' : workspaceText(json['kindLabel']),
      status: workspaceText(json['status']),
      statusLabel: workspaceText(json['statusLabel']).isEmpty ? '未读' : workspaceText(json['statusLabel']),
      intent: workspaceText(json['intent']),
      intentLabel: workspaceText(json['intentLabel']).isEmpty ? '普通互动' : workspaceText(json['intentLabel']),
      authorName: workspaceText(json['authorName']).isEmpty ? '未署名用户' : workspaceText(json['authorName']),
      body: workspaceText(json['body']),
      occurredAt: workspaceText(json['occurredAt']),
    );
  }
}

class InboxBoard {
  final bool available;
  final String emptyNotice;
  final String notice;
  final int total;
  final int unread;
  final int pending;
  final int highIntent;
  final List<InboxItem> items;

  const InboxBoard({
    required this.available,
    required this.emptyNotice,
    required this.notice,
    required this.total,
    required this.unread,
    required this.pending,
    required this.highIntent,
    required this.items,
  });

  factory InboxBoard.fromJson(Map<String, dynamic> json) {
    final items = [for (final item in workspaceMaps(json['items'])) InboxItem.fromJson(item)];
    return InboxBoard(
      available: json['available'] == true || items.isNotEmpty,
      emptyNotice: workspaceText(json['emptyNotice']),
      notice: workspaceText(json['notice']).isEmpty ? kInboxAutoSendRefusal : workspaceText(json['notice']),
      total: workspaceInt(json['total']),
      unread: workspaceInt(json['unread']),
      pending: workspaceInt(json['pending']),
      highIntent: workspaceInt(json['highIntent']),
      items: items,
    );
  }
}

class InboxReplyDraft {
  final String draft;
  final String disclaimer;
  final List<String> notices;
  final bool sendBlocked;
  final String sendNotice;

  const InboxReplyDraft({
    required this.draft,
    required this.disclaimer,
    required this.notices,
    required this.sendBlocked,
    required this.sendNotice,
  });

  factory InboxReplyDraft.fromJson(Map<String, dynamic> json) {
    return InboxReplyDraft(
      draft: workspaceText(json['draft']),
      disclaimer: workspaceText(json['disclaimer']),
      notices: [
        for (final item in (json['notices'] is List ? json['notices'] as List : const []))
          if (workspaceText(item).isNotEmpty) workspaceText(item),
      ],
      sendBlocked: json['sendBlocked'] != false,
      sendNotice: workspaceText(json['sendNotice']).isEmpty ? kInboxAutoSendRefusal : workspaceText(json['sendNotice']),
    );
  }
}

class TeamBoardMember {
  final String userId;
  final String name;
  final String role;
  final int drafts;
  final int published;
  final int pendingReview;
  final int complianceBlocked;

  const TeamBoardMember({
    required this.userId,
    required this.name,
    required this.role,
    required this.drafts,
    required this.published,
    required this.pendingReview,
    required this.complianceBlocked,
  });

  String get roleLabel {
    switch (role) {
      case 'owner':
        return '所有者';
      case 'admin':
        return '管理员';
      case 'editor':
        return '编辑';
      default:
        return '成员';
    }
  }

  factory TeamBoardMember.fromJson(Map<String, dynamic> json) {
    return TeamBoardMember(
      userId: workspaceText(json['userId']),
      name: workspaceText(json['name']).isEmpty ? '未命名成员' : workspaceText(json['name']),
      role: workspaceText(json['role']),
      drafts: workspaceInt(json['drafts']),
      published: workspaceInt(json['published']),
      pendingReview: workspaceInt(json['pendingReview']),
      complianceBlocked: workspaceInt(json['complianceBlocked']),
    );
  }
}

class TeamBoard {
  final bool available;
  final int days;
  final String windowLabel;
  final String notice;
  final int drafts;
  final int published;
  final int views;
  final int likes;
  final int comments;
  final int saves;
  final int highIntentConverted;
  final int complianceBlocked;
  final int pendingReview;
  final List<ViralScoreRow> platforms;
  final List<TeamBoardMember> members;

  const TeamBoard({
    required this.available,
    required this.days,
    required this.windowLabel,
    required this.notice,
    required this.drafts,
    required this.published,
    required this.views,
    required this.likes,
    required this.comments,
    required this.saves,
    required this.highIntentConverted,
    required this.complianceBlocked,
    required this.pendingReview,
    required this.platforms,
    required this.members,
  });

  factory TeamBoard.fromJson(Map<String, dynamic> json) {
    final totals = workspaceMap(json['totals']);
    return TeamBoard(
      available: json['available'] == true,
      days: workspaceInt(json['days']) == 0 ? 30 : workspaceInt(json['days']),
      windowLabel: workspaceText(json['windowLabel']).isEmpty ? '近 30 天' : workspaceText(json['windowLabel']),
      notice: workspaceText(json['notice']),
      drafts: workspaceInt(totals['drafts']),
      published: workspaceInt(totals['published']),
      views: workspaceInt(totals['views']),
      likes: workspaceInt(totals['likes']),
      comments: workspaceInt(totals['comments']),
      saves: workspaceInt(totals['saves']),
      highIntentConverted: workspaceInt(totals['highIntentConverted']),
      complianceBlocked: workspaceInt(totals['complianceBlocked']),
      pendingReview: workspaceInt(totals['pendingReview']),
      platforms: [
        for (final item in workspaceMaps(json['platforms']))
          ViralScoreRow(
            label: workspaceText(item['platformName']).isEmpty ? '其他平台' : workspaceText(item['platformName']),
            score: workspaceInt(item['posts']),
            comment: '',
          ),
      ],
      members: [for (final item in workspaceMaps(json['members'])) TeamBoardMember.fromJson(item)],
    );
  }
}

class InvoiceOrder {
  final String orderNo;
  final String productName;
  final double amount;
  final String status;
  final String invoiceStatus;
  final String invoiceStatusLabel;
  final bool canApply;
  final String title;
  final String rejectReason;
  final String invoiceNumber;
  final String email;

  const InvoiceOrder({
    required this.orderNo,
    required this.productName,
    required this.amount,
    required this.status,
    required this.invoiceStatus,
    required this.invoiceStatusLabel,
    required this.canApply,
    required this.title,
    required this.rejectReason,
    required this.invoiceNumber,
    required this.email,
  });

  factory InvoiceOrder.fromJson(Map<String, dynamic> json) {
    final info = workspaceMap(json['invoice_info'] ?? json['invoiceInfo']);
    final status = workspaceText(json['invoice_status'] ?? json['invoiceStatus']);
    return InvoiceOrder(
      orderNo: workspaceText(json['order_no'] ?? json['orderNo']),
      productName: workspaceText(json['product_name'] ?? json['productName']).isEmpty
          ? '会员套餐'
          : workspaceText(json['product_name'] ?? json['productName']),
      amount: workspaceDouble(json['amount']),
      status: workspaceText(json['status']),
      invoiceStatus: status.isEmpty ? 'none' : status,
      invoiceStatusLabel: workspaceText(json['invoice_status_label'] ?? json['invoiceStatusLabel']).isEmpty
          ? invoiceStatusText(status)
          : workspaceText(json['invoice_status_label'] ?? json['invoiceStatusLabel']),
      canApply: json['can_apply'] == true || json['canApply'] == true,
      title: workspaceText(info['title']),
      rejectReason: workspaceText(info['reject_reason'] ?? info['rejectReason']),
      invoiceNumber: workspaceText(info['invoice_number'] ?? info['invoiceNumber']),
      email: workspaceText(info['email']),
    );
  }
}

String invoiceStatusText(String status) {
  switch (status) {
    case 'pending':
      return '审核中';
    case 'issued':
      return '已开具';
    case 'rejected':
      return '已驳回';
    default:
      return '未申请';
  }
}

class InvoiceOrderList {
  final List<InvoiceOrder> orders;
  final bool empty;
  const InvoiceOrderList({required this.orders, required this.empty});

  factory InvoiceOrderList.fromJson(Map<String, dynamic> json) {
    final orders = [for (final item in workspaceMaps(json['orders'])) InvoiceOrder.fromJson(item)];
    return InvoiceOrderList(orders: orders, empty: json['empty'] == true || orders.isEmpty);
  }
}

class AdminInvoiceRow {
  final String orderNo;
  final String tenantName;
  final String productName;
  final double amount;
  final String invoiceStatus;
  final String invoiceStatusLabel;
  final String title;
  final String taxId;
  final String email;
  final String rejectReason;

  const AdminInvoiceRow({
    required this.orderNo,
    required this.tenantName,
    required this.productName,
    required this.amount,
    required this.invoiceStatus,
    required this.invoiceStatusLabel,
    required this.title,
    required this.taxId,
    required this.email,
    required this.rejectReason,
  });

  factory AdminInvoiceRow.fromJson(Map<String, dynamic> json) {
    final info = workspaceMap(json['invoice_info'] ?? json['invoiceInfo']);
    final status = workspaceText(json['invoice_status'] ?? json['invoiceStatus']);
    return AdminInvoiceRow(
      orderNo: workspaceText(json['order_no'] ?? json['orderNo']),
      tenantName: workspaceText(json['tenant_name'] ?? json['tenantName']),
      productName: workspaceText(json['product_name'] ?? json['productName']).isEmpty
          ? '会员套餐'
          : workspaceText(json['product_name'] ?? json['productName']),
      amount: workspaceDouble(json['amount']),
      invoiceStatus: status,
      invoiceStatusLabel: workspaceText(json['invoice_status_label'] ?? json['invoiceStatusLabel']).isEmpty
          ? invoiceStatusText(status)
          : workspaceText(json['invoice_status_label'] ?? json['invoiceStatusLabel']),
      title: workspaceText(info['title']),
      taxId: workspaceText(info['tax_id'] ?? info['taxId']),
      email: workspaceText(info['email']),
      rejectReason: workspaceText(info['reject_reason'] ?? info['rejectReason']),
    );
  }
}

class AdminInvoiceList {
  final List<AdminInvoiceRow> items;
  final int pending;
  final int issued;
  final int rejected;
  final int total;

  const AdminInvoiceList({
    required this.items,
    required this.pending,
    required this.issued,
    required this.rejected,
    required this.total,
  });

  factory AdminInvoiceList.fromJson(Map<String, dynamic> json) {
    final counts = workspaceMap(json['counts']);
    return AdminInvoiceList(
      items: [for (final item in workspaceMaps(json['items'])) AdminInvoiceRow.fromJson(item)],
      pending: workspaceInt(counts['pending']),
      issued: workspaceInt(counts['issued']),
      rejected: workspaceInt(counts['rejected']),
      total: workspaceInt(json['total']),
    );
  }
}

String? invoiceFormError({
  required String titleType,
  required String title,
  required String taxId,
  required String invoiceType,
  required String email,
}) {
  if (titleType != 'personal' && titleType != 'enterprise') return '请选择个人或企业抬头';
  if (title.trim().isEmpty) return '请填写发票抬头';
  if (invoiceType != 'electronic_general' && invoiceType != 'electronic_special') {
    return '请选择电子普通发票或电子专用发票';
  }
  final mail = email.trim();
  if (mail.isEmpty) return '请填写接收发票的邮箱';
  if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(mail)) return '请填写有效的接收邮箱';
  final tax = taxId.trim().toUpperCase();
  if ((titleType == 'enterprise' || invoiceType == 'electronic_special') && tax.isEmpty) {
    return '企业抬头必须填写纳税人识别号';
  }
  if (tax.isNotEmpty && !RegExp(r'^[0-9A-Z]{15,20}$').hasMatch(tax)) {
    return '纳税人识别号须为 15 至 20 位大写字母或数字';
  }
  if (invoiceType == 'electronic_special' && titleType != 'enterprise') {
    return '电子专用发票须使用企业抬头';
  }
  return null;
}
