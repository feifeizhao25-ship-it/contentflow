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
