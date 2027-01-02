import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../data/api_client.dart';
import '../data/api_exception.dart';
import '../data/models.dart';
import '../data/token_storage.dart';

// ============== API Client Provider ==============
final tokenStorageProvider = Provider<TokenStorage>((ref) {
  return TokenStorage();
});

final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    ref.read(tokenStorageProvider),
    onUnauthorized: () {
      ref.invalidate(authStateProvider);
    },
  );
});

// ============== Auth State ==============
final FutureProvider<bool> authStateProvider = FutureProvider<bool>((ref) async {
  final storage = ref.read(tokenStorageProvider);
  final token = await storage.readToken();
  if (token == null || token.isEmpty) return false;
  try {
    await ref.read(apiClientProvider).getUser();
    return true;
  } on ApiException catch (e) {
    if (e.statusCode == 401 || e.statusCode == 403) {
      await storage.clearToken();
      return false;
    }
    rethrow;
  }
});

// ============== Today Providers ==============
final todaySchedulesProvider = FutureProvider<List<Schedule>>((ref) async {
  final api = ref.read(apiClientProvider);
  return api.getTodaySchedules();
});

/// 注册资料选题和待审核列表。连不上就当没有，不在客户端编一条。
final homeBriefProvider = FutureProvider<HomeBrief>((ref) async {
  try {
    return await ref.read(apiClientProvider).getHomeBrief();
  } catch (_) {
    return HomeBrief.empty;
  }
});

final confirmPublishProvider = FutureProvider.family<bool, String>((
  ref,
  scheduleId,
) async {
  final api = ref.read(apiClientProvider);
  return api.confirmPublish(scheduleId);
});

final retryPublishProvider = FutureProvider.family<bool, String>((
  ref,
  scheduleId,
) async {
  final api = ref.read(apiClientProvider);
  return api.retryPublish(scheduleId);
});

// ============== Create Providers ==============
final contentPackTopicProvider = StateProvider<String>((ref) => '');

/// 首页选题卡每次点击都会递增，创作页据此把选题预填进主题输入框。
final contentPackTopicSerialProvider = StateProvider<int>((ref) => 0);

final generatedContentPackProvider = StateProvider<ContentPack?>((ref) => null);

final generateContentPackProvider = FutureProvider.family<ContentPack, String>((
  ref,
  topic,
) async {
  final api = ref.read(apiClientProvider);
  return api.generateContentPack(topic: topic);
});

// ============== Assets Providers ==============
final selectedAssetTypeProvider = StateProvider<AssetType?>((ref) => null);

final assetsProvider = FutureProvider<List<Asset>>((ref) async {
  final api = ref.read(apiClientProvider);
  final selectedType = ref.watch(selectedAssetTypeProvider);
  return api.getAssets(type: selectedType);
});

final videoWalletProvider = FutureProvider<VideoWallet>((ref) async {
  return ref.read(apiClientProvider).getVideoWallet();
});

final videoJobsProvider = FutureProvider<List<VideoJob>>((ref) async {
  return ref.read(apiClientProvider).listVideoJobs();
});

final showDraftsProvider = StateProvider<bool>((ref) => false);

final contentDraftsProvider = FutureProvider.autoDispose<List<ContentDraft>>((ref) async {
  return ref.read(apiClientProvider).getContentDrafts();
});

// ============== Analytics Providers ==============
final analyticsSummaryProvider = FutureProvider<AnalyticsSummary>((ref) async {
  final api = ref.read(apiClientProvider);
  return api.getAnalyticsSummary();
});

final analyticsOverviewProvider = FutureProvider<AnalyticsOverview>((ref) async {
  final api = ref.read(apiClientProvider);
  return api.getAnalyticsOverview();
});

final contentAnalyticsProvider = FutureProvider<List<ContentAnalytics>>((
  ref,
) async {
  final api = ref.read(apiClientProvider);
  return api.getContentAnalytics();
});

// ============== User Providers ==============
final userProvider = FutureProvider<User>((ref) async {
  final api = ref.read(apiClientProvider);
  return api.getUser();
});

// ============== Navigation ==============
final currentTabProvider = StateProvider<int>((ref) => 0);
