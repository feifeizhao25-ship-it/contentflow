import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/app_theme.dart';
import '../../core/error_text.dart';
import '../../core/illustrated.dart';
import '../../core/providers.dart';
import '../../data/api_exception.dart';
import '../../data/workspace_models.dart';
import '../workspace/workspace_chrome.dart';

class TeamBoardScreen extends ConsumerStatefulWidget {
  const TeamBoardScreen({super.key});

  @override
  ConsumerState<TeamBoardScreen> createState() => _TeamBoardScreenState();
}

class _TeamBoardScreenState extends ConsumerState<TeamBoardScreen> {
  int _days = 30;
  TeamBoard? _board;
  String _error = '';
  bool _loading = true;
  String _roleHint = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final board = await ref.read(apiClientProvider).getTeamBoard(_days);
      final user = await ref.read(apiClientProvider).getUser();
      if (!mounted) return;
      setState(() {
        _board = board;
        _roleHint = user.canManageWorkspace
            ? '你是工作区所有者或管理员，可以查看全部成员产出。邀请和移除成员仍在网页端完成。'
            : '你当前是${user.roleLabel}，可以查看本工作区产出。成员管理和开票审核需要所有者或管理员权限。';
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      final forbidden = error is ApiException && error.statusCode == 403;
      setState(() {
        _loading = false;
        _error = forbidden ? '当前账号无权查看这个工作区的产出看板' : friendlyError(error, fallback: '产出看板暂时无法加载');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final board = _board;
    return WorkspacePage(
      title: '团队产出看板',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  const CfHeroBanner(
                    asset: 'assets/images/cf_empty_insights.webp',
                    title: '成员产出总览',
                    subtitle: '按真实记录汇总，无估算数字。',
                  ),
                  const SizedBox(height: 8),
                  WorkspaceFilterBar(
                    options: const [('7', '近 7 天'), ('30', '近 30 天'), ('90', '近 90 天')],
                    value: '$_days',
                    onChanged: (value) {
                      setState(() => _days = int.parse(value));
                      _load();
                    },
                  ),
                  if (_roleHint.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        _roleHint,
                        key: const ValueKey('team-role-hint'),
                        style: TextStyle(fontSize: 13.5, height: 1.5, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.85)),
                      ),
                    ),
                  if (_error.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_error, key: const ValueKey('team-error'), style: const TextStyle(color: Color(0xFFB91C1C))),
                    ),
                  if (board != null) ...[
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(board.notice, style: TextStyle(color: AppColors.muted(context), height: 1.5)),
                    ),
                    if (!board.available)
                      const CfEmptyState(
                        asset: 'assets/images/cf_empty_insights.webp',
                        title: '还没有可汇总的产出',
                        message: '请先创作内容、登记发布，或导入平台数据和互动记录。',
                      ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        _metric('草稿', board.drafts),
                        _metric('已发布', board.published),
                        _metric('待审核', board.pendingReview),
                        _metric('评论', board.comments),
                      ],
                    ),
                    ExpansionTile(
                      title: const Text('更多指标'),
                      children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            _metric('合规拦截', board.complianceBlocked),
                            _metric('阅读或播放', board.views),
                            _metric('点赞', board.likes),
                            _metric('收藏', board.saves),
                            _metric('高意向已回复', board.highIntentConverted),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    const Text('内容状态流转', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    const SizedBox(height: 8),
                    Text('草稿 ${board.drafts} → 待审核 ${board.pendingReview} → 已发布 ${board.published}。合规拦截 ${board.complianceBlocked} 条仍停在未发布。'),
                    const SizedBox(height: 16),
                    const Text('平台分布', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    if (board.platforms.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(top: 8),
                        child: Text('这段时间还没有平台发布记录。'),
                      )
                    else
                      CfBarChart(rows: [
                        for (final row in board.platforms) (row.label, row.score.toDouble(), '${row.score}'),
                      ]),
                    const SizedBox(height: 16),
                    const Text('成员产出', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    if (board.members.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(top: 8),
                        child: Text('当前工作区没有可展示的成员。'),
                      )
                    else
                      for (final member in board.members)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(member.name),
                          subtitle: Text('${member.roleLabel} · 草稿 ${member.drafts} · 已发布 ${member.published} · 待审核 ${member.pendingReview} · 拦截 ${member.complianceBlocked}'),
                        ),
                  ],
                ],
              ),
            ),
    );
  }

  Widget _metric(String label, int value) {
    return Container(
      width: 150,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppColors.card(context), borderRadius: BorderRadius.circular(12)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(color: AppColors.muted(context), fontSize: 13)),
          Text('$value', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}
