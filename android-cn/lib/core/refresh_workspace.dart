import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../features/account/plan_usage_screen.dart';
import 'providers.dart';

/// 生成、保存、排期、确认发布之后立刻丢掉旧缓存，避免今日、素材、复盘和用量还停在上一次。
void refreshWorkspace(WidgetRef ref) {
  ref.invalidate(contentDraftsProvider);
  ref.invalidate(assetsProvider);
  ref.invalidate(analyticsOverviewProvider);
  ref.invalidate(analyticsSummaryProvider);
  ref.invalidate(todaySchedulesProvider);
  ref.invalidate(homeBriefProvider);
  ref.invalidate(userProvider);
  ref.invalidate(contentAnalyticsProvider);
  ref.invalidate(subscriptionStatusProvider);
}

/// 退出登录或换账号后丢掉上一账号的资料、草稿、用量和权限缓存。
/// 同一进程里不杀应用再登录时，必须立刻按新账号重新读取。
void clearAccountCaches(WidgetRef ref) {
  refreshWorkspace(ref);
  ref.invalidate(videoWalletProvider);
  ref.invalidate(videoJobsProvider);
  ref.invalidate(billingPlansProvider);
  ref.invalidate(upgradeQuotesProvider);
  ref.read(contentPackTopicProvider.notifier).state = '';
  ref.read(generatedContentPackProvider.notifier).state = null;
  ref.read(selectedAssetTypeProvider.notifier).state = null;
  ref.read(showDraftsProvider.notifier).state = false;
  ref.read(currentTabProvider.notifier).state = 0;
}
