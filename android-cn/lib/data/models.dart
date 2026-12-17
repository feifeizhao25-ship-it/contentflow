// ContentFlow Mobile - Models

class TitleCheck {
  final String title;
  final String statusLabel;

  const TitleCheck({required this.title, required this.statusLabel});

  factory TitleCheck.fromJson(Map<String, dynamic> json) {
    return TitleCheck(
      title: (json['title'] ?? '').toString(),
      statusLabel: (json['statusLabel'] ?? json['status_label'] ?? '').toString(),
    );
  }
}

// ============== Content Pack ==============
class ContentPack {
  final String id;
  final String topic;
  final List<String> titles;
  final List<String> hooks;
  final String script;
  final List<String> hashtags;
  final Map<String, PlatformPayload>? platformPayloads;
  final DateTime createdAt;
  final String? complianceLevel;
  final String? complianceMode;
  final String? sourcesStatus;
  final String? sourcesNote;
  final List<TitleCheck> titleChecks;

  ContentPack({
    required this.id,
    required this.topic,
    required this.titles,
    required this.hooks,
    required this.script,
    required this.hashtags,
    this.platformPayloads,
    required this.createdAt,
    this.complianceLevel,
    this.complianceMode,
    this.sourcesStatus,
    this.sourcesNote,
    this.titleChecks = const [],
  });

  /// 生成成功时也要能看懂合规结论，不只在被 400 拦住时才出现。
  String get complianceBanner {
    if (sourcesStatus == 'review_required') return '规则库待人工复核，当前为保守模式';
    if (complianceLevel == 'clear' || complianceLevel == 'ok') return '合规通过';
    if (complianceLevel == 'risk') return '有风险提示，发布前请人工核对';
    if (complianceLevel == 'violation') return '未通过合规检查';
    if (sourcesStatus == 'verified') return '合规通过';
    if (sourcesStatus == 'none') return '本次未引用外部合规资料，发布前请自行核对';
    return '';
  }

  /// 服务端没给出任何可用内容（标题、钩子、正文、标签全空或只有空白）。
  /// 这种结果不能当成「已生成」展示，也不能保存。
  bool get isEmpty =>
      titles.every((t) => t.trim().isEmpty) &&
      hooks.every((h) => h.trim().isEmpty) &&
      script.trim().isEmpty &&
      hashtags.every((h) => h.trim().isEmpty);

  factory ContentPack.fromJson(Map<String, dynamic> json) {
    final compliance = json['compliance'] is Map ? Map<String, dynamic>.from(json['compliance'] as Map) : const <String, dynamic>{};
    final checks = json['title_compliance'] ?? json['titleCompliance'];
    return ContentPack(
      id: json['id'] ?? '',
      topic: json['topic'] ?? '',
      titles: List<String>.from(json['titles'] ?? []),
      hooks: List<String>.from(json['hooks'] ?? []),
      script: json['script'] ?? '',
      hashtags: List<String>.from(json['hashtags'] ?? []),
      platformPayloads: PlatformPayload.mapFromJson(json),
      createdAt: DateTime.tryParse(json['created_at'] ?? '') ?? DateTime.now(),
      complianceLevel: (compliance['level'] ?? json['compliance_level'])?.toString(),
      complianceMode: (compliance['mode'] ?? json['compliance_mode'])?.toString(),
      sourcesStatus: (json['sources_status'] ?? json['sourcesStatus'])?.toString(),
      sourcesNote: (json['sources_note'] ?? json['sourcesNote'])?.toString(),
      titleChecks: checks is List
          ? checks.whereType<Map>().map((item) => TitleCheck.fromJson(Map<String, dynamic>.from(item))).toList()
          : const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'topic': topic,
      'titles': titles,
      'hooks': hooks,
      'script': script,
      'hashtags': hashtags,
      'platform_payloads': platformPayloads?.map(
        (k, v) => MapEntry(k, v.toJson()),
      ),
      'created_at': createdAt.toIso8601String(),
      if (complianceLevel != null || complianceMode != null)
        'compliance': {'level': complianceLevel, 'mode': complianceMode},
      if (sourcesStatus != null) 'sources_status': sourcesStatus,
      if (sourcesNote != null) 'sources_note': sourcesNote,
      if (titleChecks.isNotEmpty)
        'title_compliance': titleChecks.map((item) => {'title': item.title, 'statusLabel': item.statusLabel}).toList(),
    };
  }
}

class PlatformPayload {
  final String platform;
  final String? adaptedTitle;
  final String? adaptedContent;
  final String? coverImage;
  final List<String> hashtags;
  final int? charCount;
  final List<String> notes;

  PlatformPayload({
    required this.platform,
    this.adaptedTitle,
    this.adaptedContent,
    this.coverImage,
    this.hashtags = const [],
    this.charCount,
    this.notes = const [],
  });

  /// Reads the server's per-platform rewrite. The server sends `platform_variants` (a list of
  /// {platform, title, body, hashtags, char_count, notes}); older saved drafts carry `platform_payloads`
  /// (a map keyed by platform). Order is kept.
  static Map<String, PlatformPayload>? mapFromJson(Map<String, dynamic> json) {
    final variants = json['platform_variants'];
    if (variants is List) {
      final out = <String, PlatformPayload>{};
      for (final v in variants) {
        if (v is! Map) continue;
        final m = Map<String, dynamic>.from(v);
        final key = '${m['platform'] ?? ''}';
        if (key.isEmpty) continue;
        out[key] = PlatformPayload.fromJson(m);
      }
      return out;
    }
    final saved = json['platform_payloads'];
    if (saved is Map) {
      return {
        for (final e in saved.entries)
          '${e.key}': PlatformPayload.fromJson(Map<String, dynamic>.from(e.value as Map)),
      };
    }
    return null;
  }

  factory PlatformPayload.fromJson(Map<String, dynamic> json) {
    final tags = json['hashtags'];
    final notes = json['notes'];
    final count = json['char_count'];
    return PlatformPayload(
      platform: json['platform'] ?? '',
      adaptedTitle: json['adapted_title'] ?? (json['title'] is String && (json['title'] as String).isNotEmpty ? json['title'] : null),
      adaptedContent: json['adapted_content'] ?? json['body'],
      coverImage: json['cover_image'],
      hashtags: tags is List ? tags.map((e) => '$e').toList() : const [],
      charCount: count is num ? count.toInt() : null,
      notes: notes is List ? notes.map((e) => '$e').toList() : const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'platform': platform,
      'adapted_title': adaptedTitle,
      'adapted_content': adaptedContent,
      'cover_image': coverImage,
      'hashtags': hashtags,
      'char_count': charCount,
      'notes': notes,
    };
  }
}

// ============== Schedule ==============
enum ScheduleStatus {
  draft,
  scheduled,
  queued,
  uploading,
  submitting,
  reviewing,
  pending,
  confirmed,
  publishing,
  published,
  failed,
  retrying,
  canceled,
  manualPending,
  manualDone,
}

class Schedule {
  final String id;
  final String contentPackId;
  final String? title;
  final String platform;
  final DateTime? publishTime;
  final ScheduleStatus status;
  final String? errorMessage;
  final String body;
  final List<String> hashtags;

  Schedule({
    required this.id,
    required this.contentPackId,
    this.title,
    required this.platform,
    required this.publishTime,
    required this.status,
    this.errorMessage,
    this.body = '',
    this.hashtags = const [],
  });

  factory Schedule.fromJson(Map<String, dynamic> json) {
    final content = json['content'] is Map<String, dynamic>
        ? json['content'] as Map<String, dynamic>
        : const <String, dynamic>{};
    final account = json['platform_account'] is Map<String, dynamic>
        ? json['platform_account'] as Map<String, dynamic>
        : const <String, dynamic>{};
    final platformContent = json['platform_content'] is Map
        ? Map<String, dynamic>.from(json['platform_content'] as Map)
        : const <String, dynamic>{};
    final rawStatus = json['status']?.toString() ?? '';
    final normalizedStatus = switch (rawStatus) {
      'processing' => 'publishing',
      'submitted_unconfirmed' => 'pending',
      'cancelled' => 'canceled',
      'manual_pending' => 'manualPending',
      'manual_done' => 'manualDone',
      _ => rawStatus,
    };
    final scheduledRaw = json['scheduled_at'];
    final tags = platformContent['hashtags'] ?? content['tags'] ?? json['hashtags'];
    return Schedule(
      id: json['id'] ?? '',
      contentPackId: json['content_id'] ?? '',
      title: content['title'] ?? platformContent['title'],
      platform: _firstText([
        account['platform'],
        platformContent['platform'],
        json['platform'],
      ]),
      publishTime: scheduledRaw == null || '$scheduledRaw'.trim().isEmpty
          ? null
          : DateTime.tryParse('$scheduledRaw'),
      status: ScheduleStatus.values.firstWhere(
        (e) => e.name == normalizedStatus,
        orElse: () => ScheduleStatus.pending,
      ),
      errorMessage: json['error_message'],
      body: (platformContent['body'] ?? content['body'] ?? '').toString(),
      hashtags: tags is List ? tags.map((e) => '$e').where((e) => e.isNotEmpty).toList() : const [],
    );
  }

  String get statusText {
    switch (status) {
      case ScheduleStatus.draft:
        return '草稿';
      case ScheduleStatus.scheduled:
        return '已排期';
      case ScheduleStatus.queued:
        return '排队中';
      case ScheduleStatus.uploading:
        return '上传中';
      case ScheduleStatus.submitting:
        return '提交中';
      case ScheduleStatus.reviewing:
        return '审核中';
      case ScheduleStatus.pending:
        return '待确认';
      case ScheduleStatus.confirmed:
        return '已确认';
      case ScheduleStatus.publishing:
        return '发布中';
      case ScheduleStatus.published:
        return '已发布';
      case ScheduleStatus.failed:
        return '发布失败';
      case ScheduleStatus.retrying:
        return '重试中';
      case ScheduleStatus.canceled:
        return '已取消';
      case ScheduleStatus.manualPending:
        return '待手动发布';
      case ScheduleStatus.manualDone:
        return '已手动发布';
    }
  }
}

class ManualKit {
  final String title;
  final String body;
  final List<String> hashtags;
  final String guide;
  final String platformName;

  const ManualKit({
    required this.title,
    required this.body,
    required this.hashtags,
    required this.guide,
    required this.platformName,
  });

  factory ManualKit.fromJson(Map<String, dynamic> json) {
    final tags = json['hashtags'];
    return ManualKit(
      title: (json['title'] ?? '').toString(),
      body: (json['body'] ?? '').toString(),
      hashtags: tags is List ? tags.map((e) => '$e').toList() : const [],
      guide: (json['guide'] ?? '').toString(),
      platformName: (json['platformName'] ?? json['platform_name'] ?? '').toString(),
    );
  }
}

String _firstText(List<dynamic> values) {
  for (final value in values) {
    final text = value?.toString().trim() ?? '';
    if (text.isNotEmpty) return text;
  }
  return '';
}

// ============== Asset ==============
enum AssetType { image, video, script }

class Asset {
  final String id;
  final AssetType type;
  final String url;
  final String? thumbnail;
  final String? name;
  final DateTime uploadedAt;

  Asset({
    required this.id,
    required this.type,
    required this.url,
    this.thumbnail,
    this.name,
    required this.uploadedAt,
  });

  factory Asset.fromJson(Map<String, dynamic> json) {
    return Asset(
      id: json['id'] ?? '',
      type: AssetType.values.firstWhere(
        (e) => e.name == json['material_type'],
        orElse: () => AssetType.image,
      ),
      url: json['file_url'] ?? '',
      thumbnail: json['thumbnail'],
      name: json['name'],
      uploadedAt: DateTime.tryParse(json['created_at'] ?? '') ?? DateTime.now(),
    );
  }
}

// ============== Analytics ==============
class ContentAnalytics {
  final String contentId;
  final String title;
  final int views;
  final int likes;
  final int comments;
  final int shares;
  final double completionRate;

  ContentAnalytics({
    required this.contentId,
    required this.title,
    required this.views,
    required this.likes,
    required this.comments,
    required this.shares,
    required this.completionRate,
  });

  factory ContentAnalytics.fromJson(Map<String, dynamic> json) {
    return ContentAnalytics(
      contentId: json['content_id'] ?? '',
      title: json['title'] ?? '',
      views: json['views'] ?? 0,
      likes: json['likes'] ?? 0,
      comments: json['comments'] ?? 0,
      shares: json['shares'] ?? 0,
      completionRate: (json['completion_rate'] ?? 0).toDouble(),
    );
  }

  int get totalEngagement => likes + comments + shares;

  double get engagementRate => views > 0 ? totalEngagement / views : 0;
}

class AnalyticsSummary {
  final int totalViews;
  final int totalEngagement;
  final int totalContent;
  final List<ContentAnalytics> topContent;

  AnalyticsSummary({
    required this.totalViews,
    required this.totalEngagement,
    required this.totalContent,
    required this.topContent,
  });

  factory AnalyticsSummary.fromJson(Map<String, dynamic> json) {
    final engagement = json['engagement'] is Map<String, dynamic>
        ? json['engagement'] as Map<String, dynamic>
        : const <String, dynamic>{};
    final content = json['content'] is Map<String, dynamic>
        ? json['content'] as Map<String, dynamic>
        : const <String, dynamic>{};
    return AnalyticsSummary(
      totalViews: engagement['views'] ?? 0,
      totalEngagement:
          (engagement['likes'] ?? 0) +
          (engagement['comments'] ?? 0) +
          (engagement['shares'] ?? 0) +
          (engagement['saves'] ?? 0),
      totalContent: content['total'] ?? 0,
      topContent: const [],
    );
  }
}

// ============== Analytics overview (GET /analytics/overview, own data only) ==============
int _ovInt(dynamic v) => v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? 0;

class PublishCounts {
  final int total;
  final int published;
  final int failed;
  final int inProgress;
  final int manualPending;
  final int manualDone;
  final int cancelled;

  const PublishCounts({
    this.total = 0,
    this.published = 0,
    this.failed = 0,
    this.inProgress = 0,
    this.manualPending = 0,
    this.manualDone = 0,
    this.cancelled = 0,
  });

  factory PublishCounts.fromJson(dynamic json) {
    final m = json is Map ? json : const {};
    return PublishCounts(
      total: _ovInt(m['total']),
      published: _ovInt(m['published']),
      failed: _ovInt(m['failed']),
      inProgress: _ovInt(m['inProgress']),
      manualPending: _ovInt(m['manualPending']),
      manualDone: _ovInt(m['manualDone']),
      cancelled: _ovInt(m['cancelled']),
    );
  }
}

class AiTypeCount {
  final String type;
  final String label;
  final int count;
  const AiTypeCount({required this.type, required this.label, required this.count});
}

class AiCounts {
  final int generations;
  final List<AiTypeCount> byType;
  final int savedAsContent;
  final int approvedOrPublished;

  const AiCounts({
    this.generations = 0,
    this.byType = const [],
    this.savedAsContent = 0,
    this.approvedOrPublished = 0,
  });

  factory AiCounts.fromJson(dynamic json) {
    final m = json is Map ? json : const {};
    final rows = m['byType'] is List ? m['byType'] as List : const [];
    return AiCounts(
      generations: _ovInt(m['generations']),
      byType: [
        for (final r in rows)
          if (r is Map)
            AiTypeCount(type: '${r['type'] ?? ''}', label: '${r['label'] ?? ''}', count: _ovInt(r['count'])),
      ],
      savedAsContent: _ovInt(m['savedAsContent']),
      approvedOrPublished: _ovInt(m['approvedOrPublished']),
    );
  }
}

class OverviewPeriod {
  final PublishCounts publish;
  final AiCounts ai;
  const OverviewPeriod({this.publish = const PublishCounts(), this.ai = const AiCounts()});

  factory OverviewPeriod.fromJson(dynamic json) {
    final m = json is Map ? json : const {};
    return OverviewPeriod(publish: PublishCounts.fromJson(m['publish']), ai: AiCounts.fromJson(m['ai']));
  }
}

class FailureReason {
  final String reason;
  final int count;
  const FailureReason({required this.reason, required this.count});
}

class AnalyticsOverview {
  final OverviewPeriod week;
  final OverviewPeriod month;
  final List<FailureReason> failureReasons;

  /// false until platform authorisation is connected: the server then gives no engagement numbers at all.
  final bool engagementAvailable;
  final String engagementMessage;
  final String engagementDetail;

  const AnalyticsOverview({
    this.week = const OverviewPeriod(),
    this.month = const OverviewPeriod(),
    this.failureReasons = const [],
    this.engagementAvailable = false,
    this.engagementMessage = '',
    this.engagementDetail = '',
  });

  factory AnalyticsOverview.fromJson(Map<String, dynamic> json) {
    final eng = json['engagement'] is Map ? json['engagement'] as Map : const {};
    final reasons = json['failureReasons'] is List ? json['failureReasons'] as List : const [];
    return AnalyticsOverview(
      week: OverviewPeriod.fromJson(json['week']),
      month: OverviewPeriod.fromJson(json['month']),
      failureReasons: [
        for (final r in reasons)
          if (r is Map) FailureReason(reason: '${r['reason'] ?? ''}', count: _ovInt(r['count'])),
      ],
      engagementAvailable: eng['available'] == true,
      engagementMessage: '${eng['message'] ?? ''}',
      engagementDetail: '${eng['detail'] ?? ''}',
    );
  }
}

// ============== User ==============
/// 套餐在 GET /users/me 的 user.tenant.plan。顶层没有 plan 时不能当成免费版。
String planIdFromUserJson(Map<String, dynamic> json) {
  final tenant = json['tenant'];
  if (tenant is Map) {
    final nested = tenant['plan'];
    if (nested is String && nested.trim().isNotEmpty) return nested.trim();
  }
  final direct = json['plan'];
  if (direct is String && direct.trim().isNotEmpty) return direct.trim();
  return 'free';
}

class User {
  final String id;
  final String name;
  final String? avatar;
  final String plan; // free, pro, enterprise
  final int apiUsage;
  final int apiLimit;
  final int storageUsage;
  final int storageLimit;

  User({
    required this.id,
    required this.name,
    this.avatar,
    required this.plan,
    required this.apiUsage,
    required this.apiLimit,
    required this.storageUsage,
    required this.storageLimit,
  });

  factory User.fromJson(Map<String, dynamic> json) {
    return User(
      id: json['id'] ?? '',
      name: json['name'] ?? '',
      avatar: json['avatar'],
      plan: planIdFromUserJson(json),
      apiUsage: json['api_usage'] ?? 0,
      apiLimit: json['api_limit'] ?? 1000,
      storageUsage: json['storage_usage'] ?? 0,
      storageLimit: json['storage_limit'] ?? 500,
    );
  }

  String get planText {
    switch (plan) {
      case 'pro':
        return '个人版';
      case 'team':
        return '团队版';
      case 'enterprise':
        return '商务版';
      default:
        return '免费版';
    }
  }
}

/// 首页接口里的一条选题。只保留服务端已经写好的标题和理由，本地不补句子。
class HomeSuggestion {
  final String title;
  final String reason;
  const HomeSuggestion({required this.title, required this.reason});
}

/// 首页上待审核的一条内容。
class HomePendingItem {
  final String id;
  final String title;
  const HomePendingItem({required this.id, required this.title});
}

class HomeBrief {
  final List<HomeSuggestion> suggestions;
  final List<HomePendingItem> pending;
  const HomeBrief({this.suggestions = const [], this.pending = const []});
  static const empty = HomeBrief();

  factory HomeBrief.fromJson(Map<String, dynamic> json) {
    final suggestions = <HomeSuggestion>[];
    final rawSuggestions = json['suggestions'];
    if (rawSuggestions is List) {
      for (final item in rawSuggestions) {
        if (item is! Map) continue;
        final title = item['title']?.toString().trim() ?? '';
        if (title.isEmpty) continue;
        suggestions.add(HomeSuggestion(title: title, reason: item['reason']?.toString().trim() ?? ''));
      }
    }
    final pending = <HomePendingItem>[];
    final rawPending = json['pending_items'];
    if (rawPending is List) {
      for (final item in rawPending) {
        if (item is! Map) continue;
        final title = item['title']?.toString().trim() ?? '';
        final id = item['id']?.toString().trim() ?? '';
        if (title.isEmpty || id.isEmpty) continue;
        pending.add(HomePendingItem(id: id, title: title));
      }
    }
    return HomeBrief(suggestions: suggestions, pending: pending);
  }
}

/// A saved content (what "Save to content pack" creates). Only the fields the Assets tab needs.
class ContentDraft {
  final String id;
  final String title;
  final String body;
  final String source;
  final String status;
  final DateTime createdAt;

  ContentDraft({
    required this.id,
    required this.title,
    required this.body,
    required this.source,
    required this.status,
    required this.createdAt,
  });

  factory ContentDraft.fromJson(Map<String, dynamic> json) {
    return ContentDraft(
      id: (json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      body: (json['body'] ?? '').toString(),
      source: (json['source'] ?? '').toString(),
      status: (json['status'] ?? '').toString(),
      createdAt: DateTime.tryParse((json['created_at'] ?? '').toString()) ?? DateTime.now(),
    );
  }
}
