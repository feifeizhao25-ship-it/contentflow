import 'package:dio/dio.dart';
import '../config/global_config.dart';
import 'api_exception.dart';
import 'models.dart';
import 'subscription_status.dart';
import 'token_storage.dart';

/// The pack is built from several sequential model calls, so this one request may legitimately
/// take longer than the 30 s default used everywhere else.
const Duration kGenerateTimeout = Duration(seconds: 150);

class ApiClient {
  final Dio _dio;
  final TokenStorage _tokenStorage;

  /// [baseUrl] is for tests that build a fake client; the app always uses the validated AppConfig value.
  ApiClient(this._tokenStorage, {String? baseUrl})
    : _dio = Dio(
        BaseOptions(
          baseUrl: baseUrl ?? AppConfig.apiBaseUrl,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 30),
          headers: {'Content-Type': 'application/json', 'X-Client': 'mobile'},
        ),
      ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _tokenStorage.readToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          return handler.next(options);
        },
        onError: (error, handler) {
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
    String? targetMarket,
    String? material,
    List<String>? platforms,
  }) async {
    return _handle(
      () => _dio.post(
        '/content-pack/generate',
        options: Options(receiveTimeout: kGenerateTimeout),
        data: {
          'topic': topic,
          'count': titleCount,
          if (targetMarket != null && targetMarket.isNotEmpty)
            'targetMarket': targetMarket,
          if (material != null && material.trim().isNotEmpty)
            'material': material.trim(),
          if (platforms != null && platforms.isNotEmpty) 'platforms': platforms,
        },
      ),
      (payload) {
        // The server wraps the result twice ({data: {success, data: {...}}}); read the inner object.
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

  /// Saves the generated pack to the account's content as a cloud draft.
  Future<ContentPack> saveContentPack(ContentPack pack) async {
    await _handle(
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
    return pack;
  }

  Future<List<ContentPack>> getContentPacks() async {
    throw UnsupportedError('Content pack listing is not available yet');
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
    throw UnsupportedError(
      'Publication must be confirmed by a remote platform receipt',
    );
  }

  Future<bool> retryPublish(String scheduleId) async {
    return _handle(
      () => _dio.post('/publish/tasks/$scheduleId/retry'),
      (payload) => _extractMap(payload).isNotEmpty,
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

  /// Saved content-pack drafts, newest first.
  Future<List<ContentDraft>> getContentDrafts() async {
    return _handle(
      () => _dio.get(
        '/contents',
        queryParameters: {'status': 'draft', 'page': 1, 'pageSize': 50},
      ),
      (payload) => _extractList(
        payload,
      ).map((e) => ContentDraft.fromJson(Map<String, dynamic>.from(e))).toList(),
    );
  }

  Future<Asset> uploadAsset(String filePath, AssetType type) async {
    throw UnsupportedError(
      'Asset upload is unavailable until signed object-storage upload is configured',
    );
  }

  // ============== Analytics ==============

  Future<AnalyticsSummary> getAnalyticsSummary() async {
    return _handle(
      () => _dio.get('/analytics/dashboard'),
      (payload) => AnalyticsSummary.fromJson(_extractMap(payload)),
    );
  }

  /// Analytics page: GET /analytics/overview (own data only: publishing tasks, AI generations, failure reasons).
  /// lang=en makes the server return failure reasons and AI type names in English.
  Future<AnalyticsOverview> getAnalyticsOverview() async {
    return _handle(
      () => _dio.get('/analytics/overview?lang=en'),
      (payload) => AnalyticsOverview.fromJson(_extractMap(payload)),
    );
  }

  /// Per-post views and likes have no data source yet (platform open APIs are not connected), so nothing is
  /// requested and the list is empty; the page then says so instead of calling an endpoint that returns no list.
  Future<List<ContentAnalytics>> getContentAnalytics() async => const <ContentAnalytics>[];

  // ============== Subscription ==============

  /// Plan & monthly usage: the server's GET /billing/subscription is the single source.
  Future<SubscriptionStatus> getSubscriptionStatus() async {
    return _handle(
      () => _dio.get('/billing/subscription'),
      (payload) => SubscriptionStatus.fromJson(_extractMap(payload)),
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

  /// Downloads the personal data this account stores. Passwords and platform credentials are omitted by the server.
  Future<void> exportMyData() async {
    await _handle(() => _dio.get('/users/me/export'), (data) => data);
  }

  /// Deletes the account. A password is required when the account has one.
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
      throw ApiException('Login failed: token missing');
    }
    await persistToken(token);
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
