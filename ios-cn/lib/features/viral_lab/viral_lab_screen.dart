import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/app_theme.dart';
import '../../core/error_text.dart';
import '../../core/illustrated.dart';
import '../../core/t1_widgets.dart';
import '../../core/providers.dart';
import '../../data/api_exception.dart';
import '../../data/workspace_models.dart';
import '../workspace/workspace_chrome.dart';

class ViralLabScreen extends ConsumerStatefulWidget {
  const ViralLabScreen({super.key});

  @override
  ConsumerState<ViralLabScreen> createState() => _ViralLabScreenState();
}

class _ViralLabScreenState extends ConsumerState<ViralLabScreen> {
  final _title = TextEditingController();
  final _body = TextEditingController();
  String _mode = 'paste';
  String _contentId = '';
  String _publishId = '';
  final Set<String> _platforms = {'xhs', 'douyin'};
  ViralLabCapability? _capability;
  ViralLabSources _sources = const ViralLabSources(contents: [], published: []);
  List<ViralDiagnosis> _reports = const [];
  ViralDiagnosis? _active;
  List<ViralReplicaDraft> _drafts = const [];
  String _notice = '';
  String _error = '';
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final api = ref.read(apiClientProvider);
      final caps = await api.getViralLabCapabilities();
      final sources = await api.getViralLabSources();
      final reports = await api.listViralLabReports();
      if (!mounted) return;
      setState(() {
        _capability = caps;
        _sources = sources;
        _reports = reports;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = friendlyError(error, fallback: '暂时无法读取爆款实验室');
      });
    }
  }

  String _viralError(Object error, String fallback) {
    if (error is ApiException && (error.statusCode == 402 || error.message.contains('费用已达上限'))) {
      return kViralLabQuotaMessage;
    }
    return friendlyError(error, fallback: fallback);
  }

  Future<void> _diagnose() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = '';
      _notice = '';
      _drafts = const [];
    });
    try {
      final api = ref.read(apiClientProvider);
      final result = _mode == 'content'
          ? await api.diagnoseViralLab(contentId: _contentId)
          : _mode == 'publish'
              ? await api.diagnoseViralLab(publishTaskId: _publishId)
              : await api.diagnoseViralLab(title: _title.text, body: _body.text);
      if (!mounted) return;
      setState(() {
        _active = result;
        _reports = [result, ..._reports.where((item) => item.id != result.id)];
        _notice = '诊断完成，报告已保存';
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _viralError(error, '诊断没有完成，请稍后重试');
      });
    }
  }

  Future<void> _openReport(ViralDiagnosis item) async {
    try {
      final detail = await ref.read(apiClientProvider).getViralLabReport(item.id);
      if (!mounted) return;
      setState(() {
        _active = detail;
        _drafts = detail.replicas;
        _error = '';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _active = item;
        _drafts = item.replicas;
        _error = friendlyError(error, fallback: '暂时无法读取这条诊断记录');
      });
    }
  }

  Future<void> _replica() async {
    final active = _active;
    if (active == null || _busy) return;
    if (_platforms.isEmpty) {
      setState(() => _error = '请至少选择一个目标平台');
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final result = await ref.read(apiClientProvider).replicaViralLab(active.id, _platforms.toList());
      if (!mounted) return;
      ref.invalidate(contentDraftsProvider);
      ref.invalidate(assetsProvider);
      setState(() {
        _drafts = result.drafts;
        _notice = result.notice;
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _viralError(error, '复刻没有完成，请稍后重试');
      });
    }
  }

  void _openDrafts() {
    ref.invalidate(contentDraftsProvider);
    ref.read(showDraftsProvider.notifier).state = true;
    ref.read(currentTabProvider.notifier).state = 2;
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    return WorkspacePage(
      title: '爆款实验室',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  const WorkspaceBanner(
                    asset: 'assets/images/cf_ai_result.webp',
                    title: '爆款诊断与复刻',
                    subtitle: '诊断文案潜力，复刻至草稿箱，不会自动发布。',
                  ),
                  if (_capability != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          if (_capability!.engineLabel.isNotEmpty)
                            Chip(
                              visualDensity: VisualDensity.compact,
                              label: Text(_capability!.engineLabel, style: const TextStyle(fontSize: 12)),
                            ),
                          if (_capability!.dailyCapCny > 0)
                            Chip(
                              visualDensity: VisualDensity.compact,
                              label: Text('今日上限 ¥${(_capability!.dailyCapCny).toStringAsFixed(0)}', style: const TextStyle(fontSize: 12)),
                            ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 12),
                  WorkspaceFilterBar(
                    options: const [('paste', '粘贴文本'), ('content', '内容库作品'), ('publish', '已发布记录')],
                    value: _mode,
                    onChanged: (value) => setState(() => _mode = value),
                  ),
                  const SizedBox(height: 12),
                  if (_mode == 'paste') ...[
                    TextField(
                      key: const ValueKey('viral-title'),
                      controller: _title,
                      decoration: const InputDecoration(labelText: '标题', border: OutlineInputBorder()),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      key: const ValueKey('viral-body'),
                      controller: _body,
                      minLines: 5,
                      maxLines: 10,
                      decoration: const InputDecoration(labelText: '正文或口播脚本', border: OutlineInputBorder()),
                    ),
                  ] else if (_mode == 'content')
                    _sourcePicker(
                      emptyTitle: '内容库还没有可诊断的作品',
                      emptyMessage: '请先在创作页保存草稿，或改用粘贴文本。',
                      items: _sources.contents,
                      selected: _contentId,
                      onSelected: (id) => setState(() => _contentId = id),
                    )
                  else
                    _sourcePicker(
                      emptyTitle: '还没有已发布记录',
                      emptyMessage: '发布并回流数据后，可以从这里选择作品做诊断。',
                      items: _sources.published,
                      selected: _publishId,
                      onSelected: (id) => setState(() => _publishId = id),
                    ),
                  const SizedBox(height: 12),
                  FilledButton(
                    key: const ValueKey('viral-diagnose'),
                    onPressed: _busy ? null : _diagnose,
                    child: Text(_busy ? '正在诊断' : '开始诊断'),
                  ),
                  if (_error.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_error, key: const ValueKey('viral-error'), style: const TextStyle(color: Color(0xFFB91C1C), height: 1.5)),
                    ),
                  if (_notice.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_notice, key: const ValueKey('viral-notice'), style: const TextStyle(height: 1.5)),
                    ),
                  if (_active != null) ...[
                    const SizedBox(height: 16),
                    _reportCard(context, _active!),
                    const SizedBox(height: 12),
                    const Text('选择复刻平台', style: TextStyle(fontWeight: FontWeight.w700)),
                    Wrap(
                      spacing: 8,
                      children: [
                        for (final platform in (_capability?.platforms ?? kDefaultViralPlatforms))
                          FilterChip(
                            label: Text(platform.label),
                            selected: _platforms.contains(platform.id),
                            onSelected: (selected) => setState(() {
                              if (selected) {
                                _platforms.add(platform.id);
                              } else {
                                _platforms.remove(platform.id);
                              }
                            }),
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    FilledButton.tonal(
                      key: const ValueKey('viral-replica'),
                      onPressed: _busy ? null : _replica,
                      child: const Text('一键复刻到草稿箱'),
                    ),
                  ],
                  if (_drafts.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    const Text('已写入草稿箱', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    for (final draft in _drafts)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(draft.title.isEmpty ? '未命名草稿' : draft.title),
                        subtitle: Text(draft.platformLabel),
                      ),
                    OutlinedButton(
                      key: const ValueKey('viral-open-drafts'),
                      onPressed: _openDrafts,
                      child: const Text('查看草稿箱'),
                    ),
                  ],
                  const SizedBox(height: 20),
                  const Text('诊断记录', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                  if (_reports.isEmpty)
                    const CfEmptyState(
                      asset: 'assets/images/cf_empty_insights.webp',
                      title: '还没有诊断记录',
                      message: '完成一次诊断后，报告会保存在这里。没有记录时不会展示示例分数。',
                    )
                  else
                    for (final report in _reports)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(report.title.isEmpty ? '未命名诊断' : report.title),
                        subtitle: Text('综合潜力 ${report.overallScore} 分'),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => _openReport(report),
                      ),
                ],
              ),
            ),
    );
  }

  Widget _sourcePicker({
    required String emptyTitle,
    required String emptyMessage,
    required List<ViralLabSource> items,
    required String selected,
    required ValueChanged<String> onSelected,
  }) {
    if (items.isEmpty) {
      return CfEmptyState(
        asset: 'assets/images/cf_empty_assets.webp',
        title: emptyTitle,
        message: emptyMessage,
      );
    }
    return Column(
      children: [
        for (final item in items)
          ListTile(
            selected: selected == item.id,
            title: Text(item.title.isEmpty ? '未命名作品' : item.title),
            subtitle: Text(item.body, maxLines: 2, overflow: TextOverflow.ellipsis),
            onTap: () => onSelected(item.id),
          ),
      ],
    );
  }

  Widget _reportCard(BuildContext context, ViralDiagnosis report) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: AppColors.card(context), borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(report.title.isEmpty ? '诊断报告' : report.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(report.engineLabel.isEmpty ? '规则引擎离线分析' : report.engineLabel, style: TextStyle(color: AppColors.muted(context))),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: const Color(0x144F46E5), borderRadius: BorderRadius.circular(16)),
            child: Row(
              children: [
                const T1IconTile(icon: Icons.auto_graph_rounded),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${report.overallScore}', style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, height: 1.2)),
                      Text('综合潜力 ${report.overallScore} 分', style: const TextStyle(fontSize: 13, height: 1.5)),
                    ],
                  ),
                ),
                T1StatusPill(label: report.overallScore >= 75 ? '较高' : report.overallScore >= 55 ? '中等' : '待加强'),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (report.radar.isNotEmpty) Center(child: SizedBox(width: 240, height: 240, child: CustomPaint(painter: _RadarPainter(report.radar)))),
          _scoreLine('开头吸引', report.hookScore),
          _scoreLine('标题', report.titleScore),
          _scoreLine('结构', report.structureScore),
          for (final row in report.dimensions) _scoreLine(row.label, row.score, comment: row.comment),
          if (report.platformFit.isNotEmpty) ...[
            const SizedBox(height: 8),
            const Text('平台适配', style: TextStyle(fontWeight: FontWeight.w700)),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final row in report.platformFit)
                  T1StatusPill(label: '${row.label} ${row.score}'),
              ],
            ),
            for (final row in report.platformFit)
              T1Disclosure(summary: '${row.label}说明', child: Text(row.comment, style: const TextStyle(height: 1.5))),
          ],
          if (report.actions.isNotEmpty) ...[
            const SizedBox(height: 8),
            const Text('优化建议', style: TextStyle(fontWeight: FontWeight.w700)),
            for (final action in report.actions)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: T1ActionRow(icon: Icons.tips_and_updates_rounded, title: action, reason: '按这条改完再人工确认'),
              ),
          ],
          if (report.riskLevel.isNotEmpty) Text('合规风险：${report.riskLevel}'),
          if (report.complianceSuggestion.isNotEmpty) Text(report.complianceSuggestion, style: const TextStyle(height: 1.5)),
          if (report.complianceDisclaimer.isNotEmpty)
            T1Disclosure(
              summary: '诊断仅供参考，发布前需人工确认 · 说明',
              child: Text(report.complianceDisclaimer, style: TextStyle(color: AppColors.muted(context), height: 1.5)),
            ),
        ],
      ),
    );
  }

  Widget _scoreLine(String label, int score, {String comment = ''}) {
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.w600))),
              Text('$score 分', style: const TextStyle(fontFeatures: [FontFeature.tabularFigures()])),
            ],
          ),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(value: (score.clamp(0, 100)) / 100, minHeight: 6),
          ),
          if (comment.isNotEmpty)
            T1Disclosure(summary: '查看说明', child: Text(comment, maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: AppColors.muted(context), height: 1.5))),
        ],
      ),
    );
  }
}

String radarShortLabel(String label) {
  const known = {
    '开头吸引': '开头',
    '开头': '开头',
    '标题': '标题',
    '结构': '结构',
    '平台适配': '适配',
    '适配': '适配',
    '综合潜力': '潜力',
    '潜力': '潜力',
  };
  final text = label.trim();
  if (text.isEmpty) return '';
  return known[text] ?? (text.length <= 2 ? text : text.substring(0, 2));
}

class _RadarPainter extends CustomPainter {
  _RadarPainter(this.points);
  final List<ViralScoreRow> points;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width * 0.32;
    final count = math.max(points.length, 1);
    final grid = Paint()
      ..color = const Color(0xFFD4D4D8)
      ..style = PaintingStyle.stroke;
    final fill = Paint()
      ..color = const Color(0x336366F1)
      ..style = PaintingStyle.fill;
    final stroke = Paint()
      ..color = const Color(0xFF6366F1)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    Offset coord(int index, double score) {
      final angle = -math.pi / 2 + (index * 2 * math.pi) / count;
      final r = radius * (score.clamp(0, 100) / 100);
      return Offset(center.dx + r * math.cos(angle), center.dy + r * math.sin(angle));
    }

    for (final scale in [0.25, 0.5, 0.75, 1.0]) {
      final path = Path();
      for (var i = 0; i < count; i++) {
        final point = coord(i, scale * 100);
        if (i == 0) {
          path.moveTo(point.dx, point.dy);
        } else {
          path.lineTo(point.dx, point.dy);
        }
      }
      path.close();
      canvas.drawPath(path, grid);
    }
    final shape = Path();
    for (var i = 0; i < points.length; i++) {
      final point = coord(i, points[i].score.toDouble());
      if (i == 0) {
        shape.moveTo(point.dx, point.dy);
      } else {
        shape.lineTo(point.dx, point.dy);
      }
    }
    shape.close();
    canvas.drawPath(shape, fill);
    canvas.drawPath(shape, stroke);

    for (var i = 0; i < points.length; i++) {
      final label = radarShortLabel(points[i].label);
      if (label.isEmpty) continue;
      final angle = -math.pi / 2 + (i * 2 * math.pi) / count;
      final anchor = Offset(
        center.dx + (radius + 18) * math.cos(angle),
        center.dy + (radius + 18) * math.sin(angle),
      );
      final painter = TextPainter(
        text: TextSpan(text: label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF3F3F46))),
        textDirection: TextDirection.ltr,
      )..layout();
      final dx = (anchor.dx - painter.width / 2).clamp(0.0, size.width - painter.width);
      final dy = (anchor.dy - painter.height / 2).clamp(0.0, size.height - painter.height);
      painter.paint(canvas, Offset(dx, dy));
    }
  }

  @override
  bool shouldRepaint(covariant _RadarPainter oldDelegate) => oldDelegate.points != points;
}
