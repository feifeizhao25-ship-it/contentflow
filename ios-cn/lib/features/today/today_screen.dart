import '../../core/illustrated.dart';
import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import 'daily_focus.dart';
import '../../core/error_text.dart';
import '../../core/cn_format.dart';
import '../publish/manual_schedule.dart';
import 'package:contentflow_cn/core/friendly_error.dart';
import '../../core/info_tip.dart';

class TodayScreen extends ConsumerWidget {
  const TodayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final schedulesAsync = ref.watch(todaySchedulesProvider);
    final analyticsAsync = ref.watch(analyticsSummaryProvider);
    final briefAsync = ref.watch(homeBriefProvider);

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(todaySchedulesProvider);
            ref.invalidate(analyticsSummaryProvider);
            ref.invalidate(contentDraftsProvider);
            ref.invalidate(analyticsOverviewProvider);
            ref.invalidate(homeBriefProvider);
          },
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(child: _FocusHero(analyticsAsync: analyticsAsync)),
              SliverToBoxAdapter(child: _TopicCards(briefAsync: briefAsync)),
              const SliverToBoxAdapter(child: DailyFocusCard(showSuggestions: false)),
              const SliverToBoxAdapter(child: _VipPeakBar()),
              SliverToBoxAdapter(child: _buildSectionTitle('今日发布')),
              schedulesAsync.when(
                data: (schedules) => _buildScheduleList(context, schedules),
                loading: () => const SliverToBoxAdapter(child: CfSkeletonList(cards: 2)),
                error: (e, _) => SliverToBoxAdapter(child: Center(child: Text(friendlyError(e)))),
              ),
              const SliverToBoxAdapter(child: SizedBox(height: 100)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
      child: Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
    );
  }

  Widget _buildScheduleList(BuildContext context, List<Schedule> schedules) {
    if (schedules.isEmpty) {
      return const SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 20),
          child: CfEmptyState(
            asset: 'assets/images/cf_empty_tasks.webp',
            title: '暂无任务',
            message: '确认排期后会出现在这里。',
          ),
        ),
      );
    }

    return SliverList(
      delegate: SliverChildBuilderDelegate(
        (context, index) => RepaintBoundary(child: _buildScheduleCard(context, schedules[index])),
        childCount: schedules.length,
      ),
    );
  }

  Widget _buildScheduleCard(BuildContext context, Schedule schedule) {
    final isFailed = schedule.status == ScheduleStatus.failed;
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: isFailed ? const Color(0xFFFECACA) : AppTheme.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _buildPlatformIcon(schedule.platform),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_getPlatformName(schedule.platform), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                    Text(scheduleWhen(schedule.publishTime), key: ValueKey('schedule-when-${schedule.id}'), style: const TextStyle(color: AppTheme.textWeak, fontSize: 12)),
                  ],
                ),
              ),
              _buildStatusChip(schedule.status),
            ],
          ),
          const SizedBox(height: 10),
          Text(schedule.title ?? '未命名内容', style: const TextStyle(fontSize: 14, color: AppTheme.textPrimary)),
          if (isFailed && schedule.errorMessage != null) ...[
            const SizedBox(height: 6),
            Text('原因: ${schedule.errorMessage}', style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
          ],
          const SizedBox(height: 12),
          ScheduleTaskActions(schedule: schedule),
        ],
      ),
    );
  }

  Widget _buildPlatformIcon(String platform) {
    IconData icon;
    Color color;
    switch (platform.toLowerCase()) {
      case 'douyin':
        icon = Icons.music_note;
        color = Colors.black;
        break;
      case 'xhs':
      case 'xiaohongshu':
        icon = Icons.book;
        color = Colors.red;
        break;
      case 'bilibili':
        icon = Icons.tv;
        color = Colors.blue;
        break;
      case 'weibo':
        icon = Icons.campaign_outlined;
        color = Colors.orange.shade800;
        break;
      case 'weixin':
      case 'channels':
      case 'wechat_channels':
        icon = Icons.videocam_outlined;
        color = const Color(0xFF07C160);
        break;
      case 'wechat':
      case 'wechat_mp':
        icon = Icons.article_outlined;
        color = const Color(0xFF16A34A);
        break;
      case 'kuaishou':
        icon = Icons.movie_outlined;
        color = const Color(0xFFFF6600);
        break;
      case 'zhihu':
        icon = Icons.lightbulb_outline;
        color = const Color(0xFF0066FF);
        break;
      default:
        icon = Icons.devices_other;
        color = Colors.blueGrey;
    }
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(10)),
      child: Icon(icon, color: color, size: 20),
    );
  }

  String _getPlatformName(String platform) => platformName(platform);

  Widget _buildStatusChip(ScheduleStatus status) {
    Color color;
    String text;
    switch (status) {
      case ScheduleStatus.draft:
        color = Colors.grey;
        text = '草稿';
        break;
      case ScheduleStatus.scheduled:
        color = Colors.amber.shade800;
        text = '已排期';
        break;
      case ScheduleStatus.queued:
        color = Colors.blueGrey;
        text = '排队中';
        break;
      case ScheduleStatus.uploading:
        color = Colors.blue;
        text = '上传中';
        break;
      case ScheduleStatus.submitting:
        color = Colors.blue;
        text = '提交中';
        break;
      case ScheduleStatus.reviewing:
        color = Colors.indigo;
        text = '审核中';
        break;
      case ScheduleStatus.pending:
        color = Colors.orange;
        text = '待确认';
        break;
      case ScheduleStatus.confirmed:
        color = Colors.blue;
        text = '已确认';
        break;
      case ScheduleStatus.publishing:
        color = Colors.purple;
        text = '发布中';
        break;
      case ScheduleStatus.retrying:
        color = Colors.orange;
        text = '重试中';
        break;
      case ScheduleStatus.published:
        color = Colors.green;
        text = '已发布';
        break;
      case ScheduleStatus.failed:
        color = Colors.red;
        text = '失败';
        break;
      case ScheduleStatus.canceled:
        color = Colors.grey;
        text = '已取消';
        break;
      case ScheduleStatus.manualPending:
        color = Colors.teal;
        text = '待手动发布';
        break;
      case ScheduleStatus.manualDone:
        color = Colors.green;
        text = '已手动发布';
        break;
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
      child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 11)),
    );
  }
}

class _FocusHero extends ConsumerWidget {
  const _FocusHero({required this.analyticsAsync});
  final AsyncValue<AnalyticsSummary> analyticsAsync;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = DateTime.now();
    final weekdays = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
    final summary = analyticsAsync.valueOrNull;
    final overview = ref.watch(analyticsOverviewProvider).valueOrNull;
    final totalContent = summary == null
        ? null
        : (overview == null
            ? summary.totalContent
            : (summary.totalContent > overview.month.ai.generations
                ? summary.totalContent
                : overview.month.ai.generations));
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppTheme.brand,
        borderRadius: BorderRadius.circular(20),
        boxShadow: const [BoxShadow(color: Color(0x334F46E5), blurRadius: 18, offset: Offset(0, 8))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${now.month}月${now.day}日 · ${weekdays[now.weekday - 1]}',
                  style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600),
                ),
              ),
              const InfoTip(title: '今日数据', body: '数字来自你在多端燕里的真实记录，没有估算。', iconColor: Colors.white),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              _kpi('播放', summary == null ? '—' : formatCount(summary.totalViews)),
              _kpi('互动', summary == null ? '—' : formatCount(summary.totalEngagement)),
              _kpi('内容', totalContent == null ? '—' : '$totalContent'),
            ],
          ),
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            height: 44,
            child: FilledButton(
              onPressed: () => ref.read(currentTabProvider.notifier).state = 1,
              style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: AppTheme.brand),
              child: const Text('开始今日创作', style: TextStyle(fontWeight: FontWeight.w700)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _kpi(String label, String value) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(value, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()])),
          Text(label, style: const TextStyle(color: Color(0xFFE0E7FF), fontSize: 12)),
        ],
      ),
    );
  }
}

({String category, String duration, IconData icon}) _classifySuggestion(HomeSuggestion item, int index) {
  final text = '${item.title} ${item.reason}';
  if (RegExp(r'发布|排期|定时|提醒|待发|发出').hasMatch(text)) {
    return (category: '发布提醒', duration: '约 3 分钟', icon: Icons.schedule_send_outlined);
  }
  if (RegExp(r'复盘|数据|互动|评论|私信|趋势').hasMatch(text)) {
    return (category: '复盘洞察', duration: '约 5 分钟', icon: Icons.insights_outlined);
  }
  if (RegExp(r'热点|爆款|灵感|借势').hasMatch(text)) {
    return (category: '热点灵感', duration: '约 6 分钟', icon: Icons.local_fire_department_outlined);
  }
  const fallbackIcons = [Icons.edit_note_rounded, Icons.auto_awesome_outlined, Icons.flag_outlined];
  return (category: '选题', duration: '约 8 分钟', icon: fallbackIcons[index % fallbackIcons.length]);
}

class _TopicCards extends StatelessWidget {
  const _TopicCards({required this.briefAsync});
  final AsyncValue<HomeBrief> briefAsync;

  @override
  Widget build(BuildContext context) {
    if (briefAsync.isLoading && !briefAsync.hasValue) {
      return const CfSkeletonList(cards: 3);
    }
    final suggestions = briefAsync.valueOrNull?.suggestions ?? const <HomeSuggestion>[];
    final seen = <String>{};
    final cards = <HomeSuggestion>[];
    for (final s in suggestions) {
      final key = s.title.trim();
      if (key.isEmpty || !seen.add(key)) continue;
      cards.add(s);
      if (cards.length >= 3) break;
    }
    if (cards.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      child: Column(
        children: [
          for (var i = 0; i < cards.length; i++) ...[
            () {
              final meta = _classifySuggestion(cards[i], i);
              return _TopicCard(
                item: cards[i],
                icon: meta.icon,
                category: meta.category,
                duration: meta.duration,
              );
            }(),
            if (i != cards.length - 1) const SizedBox(height: 10),
          ],
        ],
      ),
    );
  }
}

class _TopicCard extends ConsumerWidget {
  const _TopicCard({
    required this.item,
    required this.icon,
    required this.category,
    required this.duration,
  });
  final HomeSuggestion item;
  final IconData icon;
  final String category;
  final String duration;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final title = item.title.trim();
    return Material(
      color: AppColors.card(context),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () {
          ref.read(contentPackTopicProvider.notifier).state = item.title;
          // 序号递增：同一个选题再次点击时，创作页也会重新预填。
          ref.read(contentPackTopicSerialProvider.notifier).state++;
          ref.read(currentTabProvider.notifier).state = 1;
        },
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppTheme.cardBorder),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: AppTheme.brand.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, color: AppTheme.brand, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, height: 1.4, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      children: [
                        _chip(category),
                        _chip(duration),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _chip(String label) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: const Color(0xFFF4F4F8), borderRadius: BorderRadius.circular(999)),
      child: Text(label, style: const TextStyle(fontSize: 11, color: AppTheme.textSecondary)),
    );
  }
}

class _VipPeakBar extends StatelessWidget {
  const _VipPeakBar();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppTheme.vipNight,
        borderRadius: BorderRadius.circular(14),
      ),
      child: const Row(
        children: [
          Icon(Icons.workspace_premium_outlined, color: AppTheme.vipGold, size: 18),
          SizedBox(width: 8),
          Expanded(
            child: Text('流量高峰洞察', style: TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
          ),
          Text('草稿，待主人定', style: TextStyle(color: AppTheme.vipGold, fontSize: 11)),
        ],
      ),
    );
  }
}
