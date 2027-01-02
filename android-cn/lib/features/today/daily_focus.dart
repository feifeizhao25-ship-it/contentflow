import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/app_theme.dart';
import '../../core/error_text.dart';
import '../../core/providers.dart';
import '../../core/t1_widgets.dart';
import '../../data/models.dart';

/// 首页「今日重点」：只用用户自己的真实数据（草稿、发布任务、近 7 天统计），按本地日期轮换，
/// 每天换一条；没有任何数据时给出空状态，不编造内容。
class DailyFocus {
  final String kind;
  final String headline;
  final String detail;
  const DailyFocus(this.kind, this.headline, this.detail);
}

int dayNumber(DateTime now) => DateTime(now.year, now.month, now.day).difference(DateTime(1970)).inDays;

bool _isOpenTask(Schedule s) => !const {
      ScheduleStatus.draft,
      ScheduleStatus.published,
      ScheduleStatus.failed,
      ScheduleStatus.canceled,
      ScheduleStatus.manualDone,
    }.contains(s.status);

/// 候选项都来自真实数据；按「天数 % 候选数」选一条，所以同一天稳定、隔天轮换。没有候选返回 null（空状态）。
DailyFocus? pickDailyFocus({
  required List<ContentDraft> drafts,
  required List<Schedule> schedules,
  required AnalyticsOverview? overview,
  required DateTime now,
}) {
  final day = dayNumber(now);
  final today = DateTime(now.year, now.month, now.day);
  final c = <DailyFocus>[];
  if (drafts.isNotEmpty) {
    final d = drafts[day % drafts.length];
    final age = today.difference(DateTime(d.createdAt.year, d.createdAt.month, d.createdAt.day)).inDays;
    final title = d.title.trim().isEmpty ? '（无标题草稿）' : d.title.trim();
    c.add(DailyFocus('draft', '回看一篇草稿', '《$title》${age <= 0 ? '今天创建' : '创建于 $age 天前'}，今天改一改就可以发布。你共有 ${drafts.length} 篇草稿。'));
  }
  final open = schedules.where((s) {
    if (!_isOpenTask(s)) return false;
    final when = s.publishTime;
    if (when == null) return true;
    final t = when.toLocal();
    return DateTime(t.year, t.month, t.day) == today;
  }).length;
  if (open > 0) c.add(DailyFocus('tasks', '今天有 $open 条发布任务', '到点前确认内容和平台，别错过发布时间。'));
  final w = overview?.week.publish;
  if (w != null && (w.published > 0 || w.failed > 0)) {
    c.add(DailyFocus('week', '近 7 天发布情况', '已发布 ${w.published} 条，失败 ${w.failed} 条。${w.failed > 0 ? '先看看失败原因再重试。' : '保持节奏。'}'));
  }
  final fr = overview?.failureReasons ?? const <FailureReason>[];
  if (fr.isNotEmpty && fr.first.reason.trim().isNotEmpty) {
    c.add(DailyFocus('failure', '最近最常见的失败原因', '${fr.first.reason}（${fr.first.count} 次）。解决它，发布成功率会更高。'));
  }
  final g = overview?.week.ai.generations ?? 0;
  if (g > 0) {
    final saved = overview!.week.ai.savedAsContent;
    c.add(DailyFocus('ai', '近 7 天的创作', '生成了 $g 次内容包，其中 $saved 次保存为内容。'));
  }
  if (c.isEmpty) return null;
  return c[day % c.length];
}

class DailyFocusCard extends ConsumerWidget {
  /// 测试里注入固定日期。
  final DateTime Function()? clock;
  /// 首页顶部已展示推荐卡片时设为 false，避免与顶部 3 张卡片重复。
  final bool showSuggestions;
  const DailyFocusCard({super.key, this.clock, this.showSuggestions = true});

  static const _suggestionIcons = [
    Icons.edit_note_rounded,
    Icons.schedule_send_outlined,
    Icons.insights_outlined,
    Icons.auto_awesome_outlined,
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final drafts = ref.watch(contentDraftsProvider);
    final schedules = ref.watch(todaySchedulesProvider);
    final overview = ref.watch(analyticsOverviewProvider);
    final brief = ref.watch(homeBriefProvider);
    final all = [drafts, schedules, overview, brief];
    final loading = all.any((a) => a.isLoading && !a.hasValue);
    final anyFailed = all.any((a) => a.hasError);
    Widget body;
    if (loading) {
      body = const Padding(padding: EdgeInsets.all(8), child: LinearProgressIndicator());
    } else {
      final focus = pickDailyFocus(
        drafts: drafts.valueOrNull ?? const [],
        schedules: schedules.valueOrNull ?? const [],
        overview: overview.valueOrNull,
        now: (clock ?? DateTime.now)(),
      );
      if (anyFailed && focus == null) {
        final failed = all.firstWhere((item) => item.hasError);
        body = Column(
          key: const ValueKey('daily-focus-error'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(friendlyError(failed.error, fallback: '服务暂不可用，点击重试'), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            TextButton(
              key: const ValueKey('daily-focus-retry'),
              onPressed: () {
                ref.invalidate(contentDraftsProvider);
                ref.invalidate(todaySchedulesProvider);
                ref.invalidate(analyticsOverviewProvider);
                ref.invalidate(homeBriefProvider);
              },
              child: const Text('重试'),
            ),
          ],
        );
      } else {
      final home = brief.valueOrNull ?? HomeBrief.empty;
      final extras = <Widget>[
        if (showSuggestions && home.suggestions.isNotEmpty) ...[
          const SizedBox(height: 12),
          const T1StatusPill(label: '按你的注册资料', key: ValueKey('home-suggestions')),
          for (var i = 0; i < home.suggestions.length; i++) ...[
            const SizedBox(height: 8),
            T1ActionRow(
              icon: _suggestionIcons[i % _suggestionIcons.length],
              title: home.suggestions[i].title,
              reason: home.suggestions[i].reason,
            ),
          ],
        ],
        if (home.pending.isNotEmpty) ...[
          const SizedBox(height: 12),
          const Text('待审核', key: ValueKey('home-pending'), style: TextStyle(fontSize: 12, color: Colors.grey)),
          for (final item in home.pending) ...[
            const SizedBox(height: 4),
            Text(item.title, style: const TextStyle(fontSize: 14)),
          ],
        ],
      ];
      if (focus == null) {
        body = Column(
          key: const ValueKey('daily-focus-empty'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('还没有你的内容活动', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            Text(
              (!showSuggestions || home.suggestions.isEmpty) ? '点上方推荐卡片或底部「创作」即可开始。' : '下面是按你的资料给出的选题。',
              style: const TextStyle(fontSize: 13, color: AppTheme.textSecondary),
            ),
            ...extras,
          ],
        );
      } else {
        body = Column(
          key: ValueKey('daily-focus-${focus.kind}'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(focus.headline, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, height: 1.53)),
            const SizedBox(height: 4),
            Text(focus.detail, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, height: 1.67)),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton(
                onPressed: () => ref.read(currentTabProvider.notifier).state = 1,
                style: FilledButton.styleFrom(
                  backgroundColor: AppTheme.brand,
                  foregroundColor: Colors.white,
                ),
                child: const Text('继续写', style: TextStyle(fontWeight: FontWeight.w600)),
              ),
            ),
            ...extras,
          ],
        );
      }
      }
    }
    return Container(
      key: const ValueKey('daily-focus'),
      margin: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).primaryColor.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            const T1IconTile(icon: Icons.today_rounded),
            const SizedBox(width: 8),
            Text('今日重点', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.primary, fontWeight: FontWeight.w600)),
          ]),
          const SizedBox(height: 8),
          body,
        ],
      ),
    );
  }
}
