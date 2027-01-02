import 'package:dio/dio.dart';
import '../config/cn_config.dart';
import '../core/billing_order_fields.dart';
import 'api_exception.dart';
import 'models.dart';
import 'subscription_status.dart';
import 'token_storage.dart';
import 'workspace_models.dart';

/// The pack is built from several sequential model calls, so this one request may legitimately
/// take longer than the 30 s default used everywhere else.
const Duration kGenerateTimeout = Duration(seconds: 150);

/// POST /auth/sms/send 成功体（TransformInterceptor 包在 data 里）。
class SmsCodeTicket {
  final int expiresInSeconds;
  final int resendAfterSeconds;

  const SmsCodeTicket({
    required this.expiresInSeconds,
    required this.resendAfterSeconds,
  });
}

class ApiClient {
  final Dio _dio;
  final TokenStorage _tokenStorage;
  final void Function()? _onUnauthorized;

  /// [baseUrl] is for tests that build a fake client; the app always uses the validated AppConfig value.
  /// [httpClientAdapter] 同样只给测试替换传输层，应用不传入。
  ApiClient(
    this._tokenStorage, {
    String? baseUrl,
    HttpClientAdapter? httpClientAdapter,
    void Function()? onUnauthorized,
  }) : _onUnauthorized = onUnauthorized,
       _dio = Dio(
         BaseOptions(
           baseUrl: baseUrl ?? AppConfig.apiBaseUrl,
           connectTimeout: const Duration(seconds: 10),
           receiveTimeout: const Duration(seconds: 30),
           headers: {'Content-Type': 'application/json', 'X-Client': 'mobile'},
         ),
       ) {
    if (httpClientAdapter != null) {
      _dio.httpClientAdapter = httpClientAdapter;
    }
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _tokenStorage.readToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          return handler.next(options);
        },
        onError: (error, handler) async {
          final status = error.response?.statusCode;
          final hadAuth = error.requestOptions.headers['Authorization'] != null;
          if (status == 401 && hadAuth) {
            await _tokenStorage.clearToken();
            _onUnauthorized?.call();
          }
          return handler.next(error);
        },
      ),
    );
  }

  Future<T> _handle<T>(
    Future<Response<dynamic>> Function() request,
    T Function(dynamic payload) parser,
  ) async {
    try {
      final response = await request();
      return parser(response.data);
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Map<String, dynamic> _extractMap(dynamic payload) {
    if (payload is Map<String, dynamic>) {
      final data = payload['data'];
      if (data is Map<String, dynamic>) {
        return data;
      }
      return payload;
    }
    return <String, dynamic>{};
  }

  List<dynamic> _extractList(dynamic payload) {
    if (payload is List) return payload;
    if (payload is Map<String, dynamic>) {
      final data = payload['data'];
      if (data is List) return data;
      if (data is Map<String, dynamic>) {
        for (final key in const ['items', 'tasks', 'contents', 'members']) {
          if (data[key] is List) return data[key] as List;
        }
      }
      if (payload['items'] is List) return payload['items'] as List;
    }
    return const [];
  }

  // ============== Content Pack ==============

  Future<ContentPack> generateContentPack({
    required String topic,
    int titleCount = 5,
    List<String>? platforms,
    List<String>? avoidTerms,
  }) async {
    return _handle(
      () => _dio.post(
        '/content-pack/generate',
        options: Options(receiveTimeout: kGenerateTimeout),
        data: {
          'topic': topic,
          'count': titleCount,
          if (platforms != null && platforms.isNotEmpty) 'platforms': platforms,
          // 「按建议改写重试」：把上一版被拦下的用语告诉服务端，让它避开。
          if (avoidTerms != null && avoidTerms.isNotEmpty)
            'avoidTerms': avoidTerms,
        },
      ),
      (payload) {
        // 服务端对结果包了两层（{data: {success, data: {...}}}），这里取最里面那层。
        final outer = _extractMap(payload);
        final inner = outer['data'];
        return ContentPack.fromJson(
          inner is Map<String, dynamic> ? inner : outer,
        );
      },
    );
  }

  /// The server keeps titles to 200 characters.
  static String _draftTitle(ContentPack pack) {
    final t = (pack.titles.isNotEmpty ? pack.titles.first : pack.topic).trim();
    return t.length > 200 ? t.substring(0, 200) : t;
  }

  Future<String> saveContentPack(ContentPack pack) async {
    final saved = await _handle(
      () => _dio.post(
        '/contents',
        data: {
          'title': _draftTitle(pack),
          'body': pack.script,
          'content_type': 'script',
          'tags': pack.hashtags,
          'source': 'ai',
          'ai_params': pack.toJson(),
        },
      ),
      (payload) => _extractMap(payload),
    );
    final id = (saved['id'] ?? '').toString();
    if (id.isEmpty) throw ApiException('草稿已保存，但没有返回内容编号，暂时不能加入排期');
    return id;
  }

  Future<List<ContentPack>> getContentPacks() async {
    throw UnsupportedError('内容包列表接口尚未开放');
  }

  // ============== Schedule ==============

  Future<List<Schedule>> getTodaySchedules() async {
    return _handle(
      () => _dio.get('/publish/tasks', queryParameters: {'pageSize': 50}),
      (payload) => _extractList(
        payload,
      ).map((e) => Schedule.fromJson(Map<String, dynamic>.from(e))).toList(),
    );
  }

  Future<bool> confirmPublish(String scheduleId) async {
    throw UnsupportedError('发布结果必须由平台回执确认，不能由客户端手动确认');
  }

  Future<bool> retryPublish(String scheduleId) async {
    return _handle(
      () => _dio.post('/publish/tasks/$scheduleId/retry'),
      (payload) => _extractMap(payload).isNotEmpty,
    );
  }

  /// 创建人工确认发布任务。不传排期时间时服务端记为未排期。
  Future<void> createManualTasks({
    required String contentId,
    required List<String> platforms,
    DateTime? scheduledAt,
  }) async {
    await _handle(
      () => _dio.post(
        '/publish/manual-tasks',
        data: {
          'contentId': contentId,
          'platforms': platforms,
          if (scheduledAt != null)
            'scheduledAt': scheduledAt.toUtc().toIso8601String(),
        },
      ),
      (payload) => payload,
    );
  }

  Future<ManualKit> getManualKit(String taskId) async {
    return _handle(
      () => _dio.get('/publish/tasks/$taskId/manual-kit'),
      (payload) => ManualKit.fromJson(_extractMap(payload)),
    );
  }

  Future<void> confirmManualPublished(String taskId, {String? postUrl}) async {
    await _handle(
      () => _dio.post('/publish/tasks/$taskId/manual-done', data: {
        if (postUrl != null && postUrl.trim().isNotEmpty) 'postUrl': postUrl.trim(),
      }),
      (payload) => payload,
    );
  }

  Future<Map<String, dynamic>> generatePlatformImages({required String topic, String script = '', List<String>? platforms}) {
    return _handle(
      () => _dio.post('/ai/generate-images', data: {'topic': topic, 'script': script, if (platforms != null) 'platforms': platforms}),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> generateQuoteCarousel({required int count, required String topic, String script = '', String platform = 'xhs'}) {
    return _handle(
      () => _dio.post('/ai/generate/carousel', data: {'count': count, 'topic': topic, 'script': script, 'platform': platform}),
      (payload) => _extractMap(payload),
    );
  }

  Future<({List<Map<String, dynamic>> topics, String message})> getHotList({String platform = 'xhs'}) async {
    final map = await _handle(() => _dio.get('/hot/list', queryParameters: {'platform': platform}), (payload) => _extractMap(payload));
    final topics = ((map['topics'] as List?) ?? const []).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
    return (topics: topics, message: '${map['message'] ?? ''}');
  }

  Future<List<Map<String, dynamic>>> getTopicIdeas() {
    return _handle(
      () => _dio.get('/hot/ideas'),
      (payload) => _extractList(payload).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList(),
    );
  }

  Future<void> addTopicIdea({required String text, String summary = ''}) async {
    await _handle(
      () => _dio.post('/hot/ideas', data: {'text': text, 'summary': summary, 'tags': ['手动录入']}),
      (payload) => payload,
    );
  }

  // ============== Assets ==============

  Future<List<Asset>> getAssets({AssetType? type}) async {
    return _handle(
      () => _dio.get(
        '/materials',
        queryParameters: type != null ? {'type': type.name} : null,
      ),
      (payload) => _extractList(
        payload,
      ).map((e) => Asset.fromJson(Map<String, dynamic>.from(e))).toList(),
    );
  }

  Future<VideoWallet> getVideoWallet() {
    return _handle(
      () => _dio.get('/video/wallet'),
      (payload) => VideoWallet.fromJson(_extractMap(payload)),
    );
  }

  Future<List<VideoJob>> listVideoJobs() {
    return _handle(
      () => _dio.get('/video/jobs'),
      (payload) {
        final map = _extractMap(payload);
        final jobs = map['jobs'];
        final list = jobs is List ? jobs : _extractList(payload);
        return list.map((item) => VideoJob.fromJson(Map<String, dynamic>.from(item as Map))).toList();
      },
    );
  }

  Future<void> purchaseVideo(String sku) {
    return _handle(
      () => _dio.post('/video/purchase', data: {'sku': sku}),
      (payload) => payload,
    );
  }

  Future<VideoJob> generateVideo({
    required String prompt,
    required int durationSeconds,
    required String platform,
    required String aspectRatio,
    String? contentId,
  }) {
    return _handle(
      () => _dio.post(
        '/video/generate',
        data: {
          'prompt': prompt,
          'durationSeconds': durationSeconds,
          'platform': platform,
          'aspectRatio': aspectRatio,
          'confirmFee': true,
          if (contentId != null && contentId.isNotEmpty) 'contentId': contentId,
        },
        options: Options(receiveTimeout: kGenerateTimeout),
      ),
      (payload) => VideoJob.fromJson(_extractMap(payload)),
    );
  }

  /// 首页：注册资料能对上的选题，以及待审核正文。接口失败由调用方处理。
  Future<HomeBrief> getHomeBrief() async {
    return _handle(
      () => _dio.get('/home/today'),
      (payload) => HomeBrief.fromJson(_extractMap(payload)),
    );
  }

  /// Saved content-pack drafts, newest first.
  Future<List<ContentDraft>> getContentDrafts() async {
    return _handle(
      () => _dio.get(
        '/contents',
        queryParameters: {'page': 1, 'pageSize': 50},
      ),
      (payload) => _extractList(payload)
          .map((e) => ContentDraft.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }

  /// 对象存储签名上传尚未接入。素材页不得把本地选图显示成上传成功，也不得改接外部收费存储。
  bool get assetUploadEnabled => false;

  Future<Asset> uploadAsset(String filePath, AssetType type) async {
    throw UnsupportedError('素材上传尚未开通：目前只能在本机选择图片，不会上传到服务器');
  }

  // ============== Analytics ==============

  Future<AnalyticsSummary> getAnalyticsSummary() async {
    return _handle(
      () => _dio.get('/analytics/dashboard'),
      (payload) => AnalyticsSummary.fromJson(_extractMap(payload)),
    );
  }

  /// 数据分析页：服务端 GET /analytics/overview（只含自有数据：发布任务、AI 生成、失败原因）。
  Future<AnalyticsOverview> getAnalyticsOverview() async {
    return _handle(
      () => _dio.get('/analytics/overview'),
      (payload) => AnalyticsOverview.fromJson(_extractMap(payload)),
    );
  }

  /// 单条内容的播放 / 点赞数据：目前没有任何数据来源（平台开放接口未接通），所以这里不请求、直接返回空列表，
  /// 页面据此显示「接通平台授权后显示」，而不是请求一个不返回列表的接口。
  Future<List<ContentAnalytics>> getContentAnalytics() async =>
      const <ContentAnalytics>[];

  Future<Map<String, dynamic>> getRoiBoard() {
    return _handle(() => _dio.get('/analytics/roi'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> getNextTopics() {
    return _handle(() => _dio.get('/analytics/next-topics'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> importEngagementCsv(String csv) {
    return _handle(() => _dio.post('/analytics/engagement/import-csv', data: {'csv': csv}), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> getReturnGuide() {
    return _handle(() => _dio.get('/analytics/return-guide'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> rewriteNativeTone({required String text, List<String>? platforms, String? topic, String? title}) {
    return _handle(
      () => _dio.post('/ai/native-tone/rewrite', data: {
        'text': text,
        if (platforms != null) 'platforms': platforms,
        if (topic != null) 'topic': topic,
        if (title != null) 'title': title,
      }),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> scoreNativeTone({required String text, String platform = 'xhs'}) {
    return _handle(() => _dio.post('/ai/native-tone/score', data: {'text': text, 'platform': platform}), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> prePublishReport({required String text, String? title, String platform = 'xhs'}) {
    return _handle(
      () => _dio.post('/publish/pre-publish-report', data: {'text': text, 'title': title, 'platform': platform}),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> recordEngagement(Map<String, dynamic> body) {
    return _handle(() => _dio.post('/analytics/engagement', data: body), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> bindWechatCredentials(String appId, String appSecret) {
    return _handle(
      () => _dio.post('/wechat-open/credentials', data: {'appId': appId, 'appSecret': appSecret}),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> getCompliancePack() {
    return _handle(() => _dio.get('/compliance-center/pack'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> setCompliancePack(String packId) {
    return _handle(() => _dio.put('/compliance-center/pack', data: {'packId': packId}), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> previewComplianceRewrite(String text) {
    return _handle(() => _dio.post('/compliance-center/rewrite-preview', data: {'text': text}), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> listComplianceWords() {
    return _handle(() => _dio.get('/compliance-center/words'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> saveComplianceWord({required String word, String replacement = '', String category = '自定义'}) {
    return _handle(
      () => _dio.post('/compliance-center/words', data: {'word': word, 'replacement': replacement, 'category': category}),
      (payload) => _extractMap(payload),
    );
  }

  Future<void> deleteComplianceWord(String id) async {
    await _handle(() => _dio.delete('/compliance-center/words/$id'), (payload) => payload);
  }

  Future<Map<String, dynamic>> listComplianceArchives({String? q, String? status, String? platform}) {
    return _handle(
      () => _dio.get('/compliance-center/archives', queryParameters: {
        if (q != null && q.isNotEmpty) 'q': q,
        if (status != null && status.isNotEmpty) 'status': status,
        if (platform != null && platform.isNotEmpty) 'platform': platform,
      }),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> recognizeImage({required String imageBase64, required String mimeType, String hint = ''}) {
    return _handle(
      () => _dio.post('/ai/recognize-image', data: {'imageBase64': imageBase64, 'mimeType': mimeType, 'hint': hint}),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> recognizeImageStatus() {
    return _handle(() => _dio.get('/ai/recognize-image/status'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> createStoryboard(String topic, String platform, {String body = '', String? contentId}) {
    return _handle(
      () => _dio.post('/video/storyboards', data: {
        'topic': topic,
        'title': topic,
        'platform': platform,
        'body': body,
        'content': body,
        'sourceText': body,
        if (contentId != null && contentId.isNotEmpty) 'contentId': contentId,
      }),
      (payload) => _extractMap(payload),
    );
  }

  // ============== Subscription ==============

  /// 套餐与本月用量：服务端 GET /billing/subscription 是唯一来源。
  Future<SubscriptionStatus> getSubscriptionStatus() async {
    return _handle(
      () => _dio.get('/billing/subscription'),
      (payload) => SubscriptionStatus.fromJson(_extractMap(payload)),
    );
  }

  Future<Map<String, dynamic>> getBillingPlans() {
    return _handle(() => _dio.get('/billing/plans', queryParameters: {'market': 'cn'}), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> getUpgradeQuotes({String billingCycle = 'monthly'}) {
    return _handle(
      () => _dio.get('/billing/upgrade-quotes', queryParameters: {'billingCycle': billingCycle}),
      (payload) => _extractMap(payload),
    );
  }

  Future<Map<String, dynamic>> getPaymentStatus() {
    return _handle(() => _dio.get('/billing/payment-status'), (payload) => _extractMap(payload));
  }

  Future<Map<String, dynamic>> createBillingOrder({
    required String planId,
    required String billingCycle,
    required String paymentMethod,
    required String idempotencyKey,
  }) {
    return _handle(
      () => _dio.post(
        '/billing/orders',
        data: {'planId': planId, 'billingCycle': billingCycle, 'paymentMethod': paymentMethod},
        options: Options(headers: {'Idempotency-Key': idempotencyKey}),
      ),
      (payload) {
        final order = _extractMap(payload);
        final orderNo = billingOrderNo(order);
        final paymentUrl = billingPaymentUrl(order);
        return {
          ...order,
          if (orderNo.isNotEmpty) 'orderNo': orderNo,
          if (orderNo.isNotEmpty) 'order_no': orderNo,
          'paymentUrl': paymentUrl.isEmpty ? (order['paymentUrl'] ?? order['payment_url']) : paymentUrl,
          'payment_url': paymentUrl.isEmpty ? (order['payment_url'] ?? order['paymentUrl']) : paymentUrl,
        };
      },
    );
  }

  Future<Map<String, dynamic>> reconcileBillingOrder(String orderNo) {
    return _handle(
      () => _dio.post('/billing/orders/reconcile', data: {'orderNo': orderNo}),
      (payload) => _extractMap(payload),
    );
  }

  Future<T> _workspaceCall<T>(Future<T> Function() run) async {
    try {
      return await run();
    } on ApiException catch (error) {
      if (error.statusCode == 402 || error.message.contains('费用已达上限')) {
        throw ApiException(kViralLabQuotaMessage, statusCode: error.statusCode);
      }
      rethrow;
    }
  }

  // ============== 爆款实验室 ==============

  Future<ViralLabCapability> getViralLabCapabilities() {
    return _handle(
      () => _dio.get('/viral-lab/capabilities'),
      (payload) => ViralLabCapability.fromJson(_extractMap(payload)),
    );
  }

  Future<ViralLabSources> getViralLabSources() {
    return _handle(
      () => _dio.get('/viral-lab/sources'),
      (payload) => ViralLabSources.fromJson(_extractMap(payload)),
    );
  }

  Future<List<ViralDiagnosis>> listViralLabReports() {
    return _handle(
      () => _dio.get('/viral-lab/reports'),
      (payload) => [
        for (final item in workspaceMaps(_extractMap(payload)['reports'])) ViralDiagnosis.fromJson(item),
      ],
    );
  }

  Future<ViralDiagnosis> getViralLabReport(String id) {
    return _handle(
      () => _dio.get('/viral-lab/reports/$id'),
      (payload) => ViralDiagnosis.fromJson(_extractMap(payload)),
    );
  }

  Future<ViralDiagnosis> diagnoseViralLab({
    String? contentId,
    String? publishTaskId,
    String? title,
    String? body,
  }) {
    return _workspaceCall(() => _handle(
          () => _dio.post(
            '/viral-lab/diagnose',
            options: Options(receiveTimeout: kGenerateTimeout),
            data: {
              if (contentId != null && contentId.isNotEmpty) 'contentId': contentId,
              if (publishTaskId != null && publishTaskId.isNotEmpty) 'publishTaskId': publishTaskId,
              if (title != null) 'title': title,
              if (body != null) 'body': body,
            },
          ),
          (payload) => ViralDiagnosis.fromJson(_extractMap(payload)),
        ));
  }

  Future<ViralReplicaResult> replicaViralLab(String id, List<String> platforms) {
    return _workspaceCall(() => _handle(
          () => _dio.post(
            '/viral-lab/reports/$id/replica',
            options: Options(receiveTimeout: kGenerateTimeout),
            data: {'platforms': platforms},
          ),
          (payload) => ViralReplicaResult.fromJson(_extractMap(payload)),
        ));
  }

  // ============== 互动收件箱 ==============

  Future<InboxBoard> listInbox({String platform = '', String status = '', String kind = '', String intent = ''}) {
    return _handle(
      () => _dio.get('/inbox', queryParameters: {
        if (platform.isNotEmpty) 'platform': platform,
        if (status.isNotEmpty) 'status': status,
        if (kind.isNotEmpty) 'kind': kind,
        if (intent.isNotEmpty) 'intent': intent,
      }),
      (payload) => InboxBoard.fromJson(_extractMap(payload)),
    );
  }

  Future<String> importInboxCsv(String csv) {
    return _handle(
      () => _dio.post('/inbox/import', data: {'csv': csv}),
      (payload) {
        final map = _extractMap(payload);
        final notice = workspaceText(map['notice']);
        return notice.isEmpty ? '导入完成' : notice;
      },
    );
  }

  /// 自动外发一律拒绝。界面不得提供发送按钮。
  Future<void> refuseInboxAutoSend() {
    return _handle(
      () => _dio.post('/inbox/send', data: const {}),
      (_) {},
    );
  }

  Future<InboxItem> markInboxRead(String id) {
    return _handle(
      () => _dio.post('/inbox/$id/read', data: const {}),
      (payload) => InboxItem.fromJson(_extractMap(payload)),
    );
  }

  Future<InboxItem> markInboxIntent(String id, String intent) {
    return _handle(
      () => _dio.post('/inbox/$id/intent', data: {'intent': intent}),
      (payload) => InboxItem.fromJson(_extractMap(payload)),
    );
  }

  Future<InboxItem> archiveInbox(String id) {
    return _handle(
      () => _dio.post('/inbox/$id/archive', data: const {}),
      (payload) => InboxItem.fromJson(_extractMap(payload)),
    );
  }

  Future<InboxReplyDraft> createInboxReplyDraft(String id) {
    return _handle(
      () => _dio.post('/inbox/$id/reply-draft', data: const {}),
      (payload) => InboxReplyDraft.fromJson(_extractMap(payload)),
    );
  }

  /// 保存人工改过的草稿。服务端只存文本，不会对外发送。
  Future<InboxReplyDraft> saveInboxReplyDraft(String id, String draft) {
    return _handle(
      () => _dio.post('/inbox/$id/reply-draft', data: {'useAi': true, 'aiDraft': draft}),
      (payload) => InboxReplyDraft.fromJson(_extractMap(payload)),
    );
  }

  Future<String> markInboxCopied(String id) {
    return _handle(
      () => _dio.post('/inbox/$id/copied', data: const {}),
      (payload) {
        final notice = workspaceText(_extractMap(payload)['notice']);
        return notice.isEmpty ? '草稿已复制。请到对应平台人工粘贴并确认后再发出。' : notice;
      },
    );
  }

  Future<InboxItem> markInboxReplied(String id) {
    return _handle(
      () => _dio.post('/inbox/$id/mark-replied', data: const {}),
      (payload) => InboxItem.fromJson(_extractMap(payload)),
    );
  }

  // ============== 团队看板 ==============

  Future<TeamBoard> getTeamBoard(int days) {
    return _handle(
      () => _dio.get('/team/board', queryParameters: {'days': days}),
      (payload) => TeamBoard.fromJson(_extractMap(payload)),
    );
  }

  // ============== 开票 ==============

  Future<InvoiceOrderList> listInvoiceOrders() {
    return _handle(
      () => _dio.get('/billing/invoice-orders'),
      (payload) => InvoiceOrderList.fromJson(_extractMap(payload)),
    );
  }

  Future<InvoiceOrder> applyInvoice(String orderNo, Map<String, dynamic> body) {
    return _handle(
      () => _dio.post('/billing/invoice-orders/$orderNo/invoice', data: body),
      (payload) => InvoiceOrder.fromJson(_extractMap(payload)),
    );
  }

  Future<AdminInvoiceList> listAdminInvoices({String status = 'pending'}) {
    return _handle(
      () => _dio.get('/admin/invoices', queryParameters: {'status': status, 'page': 1, 'pageSize': 50}),
      (payload) => AdminInvoiceList.fromJson(_extractMap(payload)),
    );
  }

  Future<AdminInvoiceRow> issueAdminInvoice(String orderNo, {required String invoiceNumber, String? invoicePdfUrl}) {
    return _handle(
      () => _dio.post('/admin/invoices/$orderNo/issue', data: {
        'invoice_number': invoiceNumber,
        if (invoicePdfUrl != null && invoicePdfUrl.isNotEmpty) 'invoice_pdf_url': invoicePdfUrl,
      }),
      (payload) => AdminInvoiceRow.fromJson(_extractMap(payload)),
    );
  }

  Future<AdminInvoiceRow> rejectAdminInvoice(String orderNo, {required String rejectReason}) {
    return _handle(
      () => _dio.post('/admin/invoices/$orderNo/reject', data: {'reject_reason': rejectReason}),
      (payload) => AdminInvoiceRow.fromJson(_extractMap(payload)),
    );
  }

  // ============== User ==============

  Future<User> getUser() async {
    return _handle(
      () => _dio.get('/users/me'),
      (payload) => User.fromJson(
        Map<String, dynamic>.from(
          _extractMap(payload)['user'] ?? _extractMap(payload),
        ),
      ),
    );
  }

  /// 注销账号：调用后端已有的 POST /users/me/delete-account（不可恢复）。
  /// 有密码的账号必须再输一次密码；手机号注册（无密码）的账号由后端判断。
  Future<void> deleteAccount({String? password}) async {
    await _handle(
      () => _dio.post(
        '/users/me/delete-account',
        data: {
          'confirm': true,
          if (password != null && password.isNotEmpty) 'password': password,
        },
      ),
      (data) => data,
    );
    await clearToken();
  }

  Future<void> persistToken(String token) {
    return _tokenStorage.writeToken(token);
  }

  Future<void> clearToken() {
    return _tokenStorage.clearToken();
  }

  Future<void> login({
    required String email,
    required String password,
    String? tenantSlug,
  }) async {
    final payload = await _handle(
      () => _dio.post(
        '/auth/login',
        data: {
          'email': email,
          'password': password,
          if (tenantSlug != null && tenantSlug.isNotEmpty)
            'tenant_slug': tenantSlug,
        },
      ),
      (data) => data,
    );

    final token = _extractToken(payload);
    if (token == null || token.isEmpty) {
      throw ApiException('登录失败，未返回令牌');
    }
    await persistToken(token);
  }

  /// 登录验证码。POST /api/v1/auth/sms/send
  /// 请求体 `{ "phone": "13800138000", "purpose": "login" }`。
  /// 200 的 data 为 `{ "expiresInSeconds": 300, "resendAfterSeconds": 60 }`。
  ///
  /// 未注册的手机号返回 400「尚未注册」，不会假装验证码已发出。
  /// 开发环境 SMS_PROVIDER=dev 不发真实短信，验证码固定为 123456；生产环境禁止该实现。
  /// 这里只提交调用方传入的号码，不内置测试码，也不接触短信供应商。
  Future<SmsCodeTicket> sendLoginSmsCode({required String phone}) async {
    final payload = await _handle(
      () => _dio.post(
        '/auth/sms/send',
        data: {'phone': phone, 'purpose': 'login'},
      ),
      (data) => data,
    );
    final map = _extractMap(payload);
    return SmsCodeTicket(
      expiresInSeconds: _positiveSeconds(map['expiresInSeconds'], 300),
      resendAfterSeconds: _positiveSeconds(map['resendAfterSeconds'], 60),
    );
  }

  /// 手机号 + 短信验证码登录。POST /api/v1/auth/login/sms
  /// 请求体 `{ "phone", "code" }`。成功 data 含 user、token、refreshToken。
  /// 与邮箱登录相同，只把 access token 写入本机安全存储。
  Future<void> loginWithSms({
    required String phone,
    required String code,
  }) async {
    final payload = await _handle(
      () => _dio.post('/auth/login/sms', data: {'phone': phone, 'code': code}),
      (data) => data,
    );
    final token = _extractToken(payload);
    if (token == null || token.isEmpty) {
      throw ApiException('登录失败，未返回令牌');
    }
    await persistToken(token);
  }

  /// 注册验证码。POST /api/v1/auth/sms/send，purpose 为 register。
  Future<SmsCodeTicket> sendRegisterSmsCode({required String phone}) async {
    final payload = await _handle(
      () => _dio.post(
        '/auth/sms/send',
        data: {'phone': phone, 'purpose': 'register'},
      ),
      (data) => data,
    );
    final map = _extractMap(payload);
    return SmsCodeTicket(
      expiresInSeconds: _positiveSeconds(map['expiresInSeconds'], 300),
      resendAfterSeconds: _positiveSeconds(map['resendAfterSeconds'], 60),
    );
  }

  /// 手机号注册。POST /api/v1/auth/register/phone。成功后与登录一样只保存访问令牌。
  Future<void> registerWithPhone({
    required String phone,
    required String code,
    required bool agreedToTerms,
    required bool confirmedAge16,
  }) async {
    final payload = await _handle(
      () => _dio.post(
        '/auth/register/phone',
        data: {
          'phone': phone,
          'code': code,
          'agreedToTerms': agreedToTerms,
          'confirmedAge18': confirmedAge16,
          'confirmedAge16': confirmedAge16,
        },
      ),
      (data) => data,
    );
    final token = _extractToken(payload);
    if (token == null || token.isEmpty) {
      throw ApiException('注册失败，未返回令牌');
    }
    await persistToken(token);
  }

  /// 邮箱注册。POST /api/v1/auth/register。成功后与登录一样只保存访问令牌。
  Future<void> registerWithEmail({
    required String email,
    required String password,
    required bool agreedToTerms,
    required bool confirmedAge16,
  }) async {
    final payload = await _handle(
      () => _dio.post(
        '/auth/register',
        data: {
          'email': email,
          'password': password,
          'agreedToTerms': agreedToTerms,
          'confirmedAge18': confirmedAge16,
          'confirmedAge16': confirmedAge16,
        },
      ),
      (data) => data,
    );
    final token = _extractToken(payload);
    if (token == null || token.isEmpty) {
      throw ApiException('注册失败，未返回令牌');
    }
    await persistToken(token);
  }

  static int _positiveSeconds(dynamic value, int fallback) {
    final parsed = value is num
        ? value.toInt()
        : int.tryParse('${value ?? ''}');
    if (parsed == null || parsed <= 0) return fallback;
    return parsed;
  }

  String? _extractToken(dynamic payload) {
    if (payload is Map<String, dynamic>) {
      final data = payload['data'];
      if (data is Map<String, dynamic>) {
        return data['token'] ?? data['access_token'] ?? data['jwt'];
      }
      return payload['token'] ?? payload['access_token'] ?? payload['jwt'];
    }
    return null;
  }
}
