import '../../core/illustrated.dart';
import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import '../../core/cn_format.dart';
import '../../data/models.dart';
import '../viral_lab/viral_lab_screen.dart';
import '../inbox/inbox_screen.dart';
import '../team/team_board_screen.dart';
import 'overview_section.dart';
import 'data_return_wizard.dart';
import '../../core/error_text.dart';
import 'package:contentflow_cn/core/friendly_error.dart';

class InsightsScreen extends ConsumerWidget {
  const InsightsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final contentAsync = ref.watch(contentAnalyticsProvider);

    return Scaffold(
            body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(analyticsOverviewProvider);
            ref.invalidate(contentAnalyticsProvider);
          },
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(child: _buildHeader(context)),
              const SliverToBoxAdapter(child: _InsightsHero()),
              SliverToBoxAdapter(child: _buildToolTiles(context)),
              const SliverToBoxAdapter(child: _VipAttributionCard()),
              const SliverToBoxAdapter(child: OverviewSection()),
              const SliverToBoxAdapter(child: DataReturnWizard()),

              // Winner Alert
              contentAsync.when(
                data: (contents) {
                  if (contents.isEmpty) {
                    return const SliverToBoxAdapter(child: SizedBox.shrink());
                  }
                  final topContent = contents.first;
                  if (topContent.engagementRate > 0.05) {
                    return SliverToBoxAdapter(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const CfSectionTitle(icon: Icons.local_fire_department, title: '爆款提示'),
                          _buildWinnerAlert(context, topContent),
                        ],
                      ),
                    );
                  }
                  return const SliverToBoxAdapter(child: SizedBox.shrink());
                },
                loading: () =>
                    const SliverToBoxAdapter(child: SizedBox.shrink()),
                error: (_, __) =>
                    const SliverToBoxAdapter(child: SizedBox.shrink()),
              ),

              // 互动率对比（真实数据条形图；无数据时不显示）
              contentAsync.when(
                data: (contents) {
                  if (contents.isEmpty) {
                    return const SliverToBoxAdapter(child: SizedBox.shrink());
                  }
                  final top = [...contents]
                    ..sort((x, y) => y.engagementRate.compareTo(x.engagementRate));
                  final rows = top.take(6).map((c) => (
                        c.title.isEmpty ? '（无标题）' : c.title,
                        c.engagementRate,
                        '${(c.engagementRate * 100).toStringAsFixed(1)}%',
                      )).toList();
                  return SliverToBoxAdapter(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const CfSectionTitle(icon: Icons.stacked_bar_chart, title: '互动率对比'),
                        Container(
                          margin: const EdgeInsets.symmetric(horizontal: 20),
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: AppColors.card(context),
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: CfBarChart(rows: rows),
                        ),
                      ],
                    ),
                  );
                },
                loading: () => const SliverToBoxAdapter(child: SizedBox.shrink()),
                error: (_, __) => const SliverToBoxAdapter(child: SizedBox.shrink()),
              ),

              // Content List
              SliverToBoxAdapter(child: const CfSectionTitle(icon: Icons.list_alt, title: '内容列表')),

              contentAsync.when(
                data: (contents) => contents.isEmpty
                    ? const SliverToBoxAdapter(
                        child: CfEmptyState(
                          asset: 'assets/images/cf_empty_insights.webp',
                          title: '还没有可复盘的内容',
                          message: '每条内容的播放、互动和互动率，要等平台授权接通后才能显示，现在不会显示任何估算数字。',
                        ),
                      )
                    : SliverList(
                        delegate: SliverChildBuilderDelegate(
                          (context, index) =>
                              _buildContentItem(context, contents[index]),
                          childCount: contents.length,
                        ),
                      ),
                loading: () => const SliverToBoxAdapter(
                  child: CfLoading(),
                ),
                error: (e, _) =>
                    SliverToBoxAdapter(child: Center(child: Text(friendlyError(e)))),
              ),

              const SliverToBoxAdapter(child: SizedBox(height: 100)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.fromLTRB(20, 16, 20, 8),
      child: Text('复盘', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
    );
  }

  Widget _buildToolTiles(BuildContext context) {
    Widget tile(IconData icon, String title, Widget page) {
      return Expanded(
        child: Material(
          color: AppColors.card(context),
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => page)),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 14),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: AppTheme.cardBorder)),
              child: Column(
                children: [
                  Icon(icon, color: AppTheme.brand, size: 20),
                  const SizedBox(height: 6),
                  Text(title, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
      child: Row(
        children: [
          tile(Icons.local_fire_department_outlined, '爆款', const ViralLabScreen()),
          const SizedBox(width: 8),
          tile(Icons.inbox_outlined, '收件箱', const InboxScreen()),
          const SizedBox(width: 8),
          tile(Icons.leaderboard_outlined, '看板', const TeamBoardScreen()),
        ],
      ),
    );
  }

  Widget _buildWinnerAlert(BuildContext context, ContentAnalytics content) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [Colors.orange.shade400, Colors.red.shade400],
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.local_fire_department, color: Colors.white),
              SizedBox(width: 8),
              Text(
                '本内容表现优秀!',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                  fontSize: 16,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            '互动率高于 5%，建议对照原文复盘亮点。',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.9)),
          ),
        ],
      ),
    );
  }

  Widget _buildContentItem(BuildContext context, ContentAnalytics content) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  content.title,
                  style: const TextStyle(fontWeight: FontWeight.bold),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    _buildMetric(
                      Icons.play_arrow,
                      _formatNumber(content.views),
                      Colors.blue,
                    ),
                    const SizedBox(width: 16),
                    _buildMetric(
                      Icons.thumb_up,
                      _formatNumber(content.likes),
                      Colors.orange,
                    ),
                    const SizedBox(width: 16),
                    _buildMetric(
                      Icons.share,
                      _formatNumber(content.shares),
                      Colors.green,
                    ),
                  ],
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: _getEngagementColor(
                content.engagementRate,
              ).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Text(
              '${(content.engagementRate * 100).toStringAsFixed(1)}%',
              style: TextStyle(
                color: _getEngagementColor(content.engagementRate),
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMetric(IconData icon, String value, Color color) {
    return Row(
      children: [
        Icon(icon, size: 14, color: color),
        const SizedBox(width: 4),
        Text(value, style: TextStyle(color: color, fontSize: 14)),
      ],
    );
  }

  Color _getEngagementColor(double rate) {
    if (rate > 0.1) return Colors.green.shade800;
    if (rate > 0.05) return Colors.orange.shade800;
    return const Color(0xFF3F3F46);
  }

  String _formatNumber(int number) => formatCount(number);
}

class _InsightsHero extends ConsumerWidget {
  const _InsightsHero();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(analyticsOverviewProvider);
    return async.when(
      loading: () => const CfSkeletonList(cards: 2),
      error: (_, __) => const Padding(
        padding: EdgeInsets.symmetric(horizontal: 20),
        child: Text('数据暂时没加载出来，下拉刷新再试一次。'),
      ),
      data: (overview) {
        final week = overview.week;
        final published = week.publish.published + week.publish.manualDone;
        final trendValues = <double>[
          week.publish.total.toDouble(),
          published.toDouble(),
          week.publish.manualPending.toDouble(),
          week.publish.failed.toDouble(),
          week.ai.generations.toDouble(),
          week.ai.savedAsContent.toDouble(),
          week.ai.approvedOrPublished.toDouble(),
        ];
        final trendEmpty = trendValues.every((value) => value <= 0);
        return Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Column(
            children: [
              Row(
                children: [
                  _kpi('已发布', '$published'),
                  const SizedBox(width: 8),
                  _kpi('失败', '${week.publish.failed}'),
                  const SizedBox(width: 8),
                  _kpi('生成', '${week.ai.generations}'),
                ],
              ),
              const SizedBox(height: 12),
              Container(
                height: trendEmpty ? 196 : 140,
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.card(context),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.cardBorder),
                ),
                child: trendEmpty
                    ? _TrendEmptyState(
                        values: trendValues,
                        onCreate: () => ref.read(currentTabProvider.notifier).state = 1,
                      )
                    : CustomPaint(painter: _AreaPainter(values: trendValues)),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _kpi(String label, String value) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppTheme.cardBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()])),
            Text(label, style: const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
          ],
        ),
      ),
    );
  }
}

/// 复盘趋势图零数据时的空态：保留底部基线，叠加说明与「去创作第一篇内容」入口。
class _TrendEmptyState extends StatelessWidget {
  const _TrendEmptyState({required this.values, required this.onCreate});
  final List<double> values;
  final VoidCallback onCreate;

  @override
  Widget build(BuildContext context) {
    return Stack(
      key: const ValueKey('insights-trend-empty'),
      children: [
        Positioned.fill(
          child: Opacity(opacity: 0.45, child: CustomPaint(painter: _AreaPainter(values: values))),
        ),
        Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.show_chart_rounded, color: AppTheme.brand.withValues(alpha: 0.8), size: 28),
              const SizedBox(height: 6),
              const Text(
                '还没有趋势数据',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              const Text(
                '完成首次创作或发布后，这里会自动生成趋势曲线。',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12.5, height: 1.5, color: AppTheme.textSecondary),
              ),
              const SizedBox(height: 10),
              FilledButton.icon(
                key: const ValueKey('insights-empty-create'),
                onPressed: onCreate,
                icon: const Icon(Icons.edit_note_rounded, size: 18),
                label: const Text('去创作第一篇内容'),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _AreaPainter extends CustomPainter {
  _AreaPainter({required this.values});
  final List<double> values;

  @override
  void paint(Canvas canvas, Size size) {
    if (values.isEmpty) return;
    final max = values.fold<double>(1, (a, b) => a > b ? a : b);
    final path = Path();
    for (var i = 0; i < values.length; i++) {
      final x = size.width * (i / (values.length - 1));
      final y = size.height - (values[i] / max) * (size.height - 8) - 4;
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        final prevX = size.width * ((i - 1) / (values.length - 1));
        final prevY = size.height - (values[i - 1] / max) * (size.height - 8) - 4;
        final cx = (prevX + x) / 2;
        path.cubicTo(cx, prevY, cx, y, x, y);
      }
    }
    final fill = Path.from(path)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();
    canvas.drawPath(fill, Paint()..color = const Color(0x334F46E5));
    canvas.drawPath(path, Paint()
      ..color = AppTheme.brand
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2);
  }

  @override
  bool shouldRepaint(covariant _AreaPainter oldDelegate) => oldDelegate.values != values;
}

class _VipAttributionCard extends StatelessWidget {
  const _VipAttributionCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 4, 20, 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: AppTheme.vipNight, borderRadius: BorderRadius.circular(16)),
      child: const Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('爆款归因', style: TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
          SizedBox(height: 4),
          Text('草稿，待主人定', style: TextStyle(color: AppTheme.vipGold, fontSize: 12)),
        ],
      ),
    );
  }
}
