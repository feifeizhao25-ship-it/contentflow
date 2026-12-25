import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/cn_format.dart';
import '../../core/error_text.dart';
import '../../core/providers.dart';
import '../../core/refresh_workspace.dart';
import '../create/platform_cover.dart';
import '../voice/voice.dart';
import '../../data/models.dart';

/// 手机端只做人工确认排期，不承诺全平台一键自动发布。
const String kManualScheduleNotice =
    '这是人工确认发布：系统只帮你排期并准备文案，需要你自己打开对应平台粘贴后发布。不是全平台一键自动发布。';

const List<MapEntry<String, String>> kManualSchedulePlatforms = [
  MapEntry('douyin', '抖音'),
  MapEntry('xhs', '小红书'),
  MapEntry('weixin', '视频号'),
  MapEntry('wechat_mp', '公众号'),
  MapEntry('bilibili', 'B站'),
  MapEntry('weibo', '微博'),
  MapEntry('zhihu', '知乎'),
  MapEntry('toutiao', '头条号'),
  MapEntry('baijiahao', '百家号'),
  MapEntry('kuaishou', '快手'),
];

String scheduleWhen(DateTime? time) {
  if (time == null) return '未排期/随时可发';
  return DateFormat('MM-dd HH:mm').format(time.toLocal());
}

String mobilePublishHint(String message) {
  return message
      .replaceAll('到内容库点「发布」', '在创作页或草稿里点「加入发布排期（人工确认）」')
      .replaceAll('内容库里的发布按钮', '「加入发布排期（人工确认）」');
}

class ManualScheduleSheet extends ConsumerStatefulWidget {
  final Future<String> Function() ensureContentId;
  const ManualScheduleSheet({super.key, required this.ensureContentId});

  @override
  ConsumerState<ManualScheduleSheet> createState() => _ManualScheduleSheetState();
}

class _ManualScheduleSheetState extends ConsumerState<ManualScheduleSheet> {
  final Set<String> _platforms = {'douyin'};
  DateTime? _when;
  bool _saving = false;
  String? _error;

  Future<void> _pickTime() async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _when ?? now,
      firstDate: now.subtract(const Duration(days: 0)),
      lastDate: now.add(const Duration(days: 365)),
      helpText: '选择排期日期',
      cancelText: '取消',
      confirmText: '确定',
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_when ?? now),
      helpText: '选择排期时间',
      cancelText: '取消',
      confirmText: '确定',
    );
    if (time == null || !mounted) return;
    setState(() {
      _when = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    });
  }

  Future<void> _submit() async {
    if (_saving) return;
    if (_platforms.isEmpty) {
      setState(() => _error = '请至少选择一个平台');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final contentId = await widget.ensureContentId();
      await ref.read(apiClientProvider).createManualTasks(
            contentId: contentId,
            platforms: _platforms.toList(),
            scheduledAt: _when,
          );
      refreshWorkspace(ref);
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('已加入人工确认发布排期。到「今日」可以复制文案，自己发布后再点「我已手动发布」。')),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = mobilePublishHint(friendlyError(error, fallback: '加入排期失败，请稍后重试')));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(left: 20, right: 20, bottom: MediaQuery.viewInsetsOf(context).bottom + 16),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('加入发布排期（人工确认）', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              Text(kManualScheduleNotice, key: const ValueKey('manual-schedule-notice'), style: TextStyle(fontSize: 13, height: 1.45, color: Colors.grey.shade700)),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final platform in kManualSchedulePlatforms)
                    FilterChip(
                      key: ValueKey('schedule-${platform.key}'),
                      label: Text(platform.value),
                      selected: _platforms.contains(platform.key),
                      onSelected: _saving
                          ? null
                          : (selected) => setState(() {
                                if (selected) {
                                  _platforms.add(platform.key);
                                } else {
                                  _platforms.remove(platform.key);
                                }
                              }),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: Text(_when == null ? '未排期/随时可发' : '排期：${scheduleWhen(_when)}')),
                  TextButton(onPressed: _saving ? null : _pickTime, child: const Text('选择时间')),
                  if (_when != null)
                    TextButton(onPressed: _saving ? null : () => setState(() => _when = null), child: const Text('随时可发')),
                ],
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, key: const ValueKey('manual-schedule-error'), style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ],
              const SizedBox(height: 12),
              FilledButton(
                key: const ValueKey('manual-schedule-submit'),
                onPressed: _saving ? null : _submit,
                child: _saving
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('创建人工确认任务'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

Future<void> showManualScheduleSheet({
  required BuildContext context,
  required Future<String> Function() ensureContentId,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheetContext) => ManualScheduleSheet(ensureContentId: ensureContentId),
  );
}

class ScheduleTaskActions extends ConsumerStatefulWidget {
  final Schedule schedule;
  const ScheduleTaskActions({super.key, required this.schedule});

  @override
  ConsumerState<ScheduleTaskActions> createState() => _ScheduleTaskActionsState();
}

class _ScheduleTaskActionsState extends ConsumerState<ScheduleTaskActions> {
  bool _busy = false;

  Future<void> _retry() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await ref.read(apiClientProvider).retryPublish(widget.schedule.id);
      ref.invalidate(todaySchedulesProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已提交重试')));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(mobilePublishHint(friendlyError(error, fallback: '重试失败，请稍后重试')))),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openKit() async {
    if (_busy) return;
    setState(() => _busy = true);
    var title = widget.schedule.title ?? '';
    var body = widget.schedule.body;
    var tags = widget.schedule.hashtags;
    var guide = '请复制文案后自己到${platformName(widget.schedule.platform)}发布。这是人工确认发布，不是自动发布。';
    var cover = '';
    var ratio = '3:4';
    try {
      final kit = await ref.read(apiClientProvider).getManualKit(widget.schedule.id);
      title = kit.title.isEmpty ? title : kit.title;
      body = kit.body.isEmpty ? body : kit.body;
      if (kit.hashtags.isNotEmpty) tags = kit.hashtags;
      if (kit.guide.isNotEmpty) guide = kit.guide;
      cover = kit.coverImageUrl ?? '';
      if (kit.aspectRatio.isNotEmpty) ratio = kit.aspectRatio;
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(friendlyError(error, fallback: '素材加载失败，先展示任务里已有的文案'))),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    final text = [title, body, tags.join(' ')].where((part) => part.trim().isNotEmpty).join('\n\n');
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
        child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('人工发布素材 · ${platformName(widget.schedule.platform)}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              Text(guide, style: TextStyle(fontSize: 13, color: Colors.grey.shade700)),
              if (cover.isNotEmpty) ...[
                const SizedBox(height: 12),
                PlatformCover(url: cover, aspectRatio: ratio),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    key: const ValueKey('copy-manual-image'),
                    onPressed: () => copyPlatformImage(sheetContext, cover),
                    icon: const Icon(Icons.save_alt, size: 18),
                    label: const Text('复制配图'),
                  ),
                ),
              ],
              const SizedBox(height: 8),
              Text(title.isEmpty ? '（无标题）' : title, style: const TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Text(body.isEmpty ? '（无正文）' : body, maxLines: 8, overflow: TextOverflow.ellipsis),
              if (tags.isNotEmpty) ...[const SizedBox(height: 8), Text(tags.join(' '))],
              const SizedBox(height: 12),
              OutlinedButton(
                key: const ValueKey('copy-manual-kit'),
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: text));
                  if (sheetContext.mounted) {
                    ScaffoldMessenger.of(sheetContext).showSnackBar(const SnackBar(content: Text('已复制标题、正文和标签')));
                  }
                },
                child: const Text('一键复制标题、正文和标签'),
              ),
            ],
          ),
        ),
        ),
      ),
    );
  }

  Future<void> _confirm() async {
    if (_busy) return;
    setState(() => _busy = true);
    Map<String, dynamic>? report;
    var title = widget.schedule.title ?? '';
    var body = widget.schedule.body;
    try {
      final kit = await ref.read(apiClientProvider).getManualKit(widget.schedule.id);
      if (kit.title.isNotEmpty) title = kit.title;
      if (kit.body.isNotEmpty) body = kit.body;
      report = await ref.read(apiClientProvider).prePublishReport(text: body, title: title, platform: widget.schedule.platform);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(friendlyError(error, fallback: '体检结论暂时无法读取，仍需人工确认后才能记录'))),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    final postUrl = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ManualConfirmSheet(
        title: title,
        body: body,
        report: report,
      ),
    );
    if (postUrl == null) return;
    setState(() => _busy = true);
    try {
      await ref.read(apiClientProvider).confirmManualPublished(widget.schedule.id, postUrl: postUrl);
      refreshWorkspace(ref);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已记录为手动发布。可到复盘页按三条路径回流数据。')));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(friendlyError(error, fallback: '确认失败，请稍后重试'))),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final schedule = widget.schedule;
    final failed = schedule.status == ScheduleStatus.failed;
    final manual = schedule.status == ScheduleStatus.manualPending;
    final waiting = [
      ScheduleStatus.pending,
      ScheduleStatus.scheduled,
      ScheduleStatus.queued,
    ].contains(schedule.status);
    if (!failed && !manual && !waiting) return const SizedBox.shrink();
    return Column(
      children: [
        if (waiting)
          Tooltip(
            message: '已提交发布，正在等平台回执。通常几分钟内出结果，无需操作。',
            child: OutlinedButton.icon(
              onPressed: null,
              icon: const Icon(Icons.schedule_send),
              label: const Text('等待回执', overflow: TextOverflow.ellipsis),
            ),
          ),
        if (failed)
          ElevatedButton.icon(
            key: ValueKey('retry-${schedule.id}'),
            onPressed: _busy ? null : _retry,
            icon: _busy
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.refresh),
            label: const Text('修复重试'),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.orange, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 12)),
          ),
        if (manual) ...[
          OutlinedButton.icon(
            key: ValueKey('manual-kit-${schedule.id}'),
            onPressed: _busy ? null : _openKit,
            icon: const Icon(Icons.copy_all_outlined),
            label: const Text('查看人工发布素材'),
          ),
          const SizedBox(height: 8),
          FilledButton.icon(
            key: ValueKey('manual-done-${schedule.id}'),
            onPressed: _busy ? null : _confirm,
            icon: const Icon(Icons.check),
            label: const Text('我已手动发布'),
          ),
        ],
      ],
    );
  }
}

/// 人工确认发布底栏自己持有作品链接输入框，关闭动画结束后再释放控制器。
class _ManualConfirmSheet extends StatefulWidget {
  const _ManualConfirmSheet({
    required this.title,
    required this.body,
    required this.report,
  });

  final String title;
  final String body;
  final Map<String, dynamic>? report;

  @override
  State<_ManualConfirmSheet> createState() => _ManualConfirmSheetState();
}

class _ManualConfirmSheetState extends State<_ManualConfirmSheet> {
  late final TextEditingController _urlController;
  var _aiChecked = false;
  var _publishedChecked = false;

  @override
  void initState() {
    super.initState();
    _urlController = TextEditingController();
  }

  @override
  void dispose() {
    _urlController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(left: 20, right: 20, bottom: MediaQuery.viewInsetsOf(context).bottom + 16),
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.75,
          child: SingleChildScrollView(
            key: const ValueKey('manual-confirm-scroll'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('人工确认发布', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                const Text('请先看体检结论，确认「AI 生成」标识，复制文案和封面后自己到平台发布。系统不会自动外发。'),
                const SizedBox(height: 8),
                Text('体检结论：${widget.report?['overall'] ?? '需人工确认'}'),
                if ('${widget.report?['disclaimer'] ?? ''}'.isNotEmpty) Text('${widget.report?['disclaimer']}'),
                const SizedBox(height: 8),
                Text(widget.title.isEmpty ? '（无标题）' : widget.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                SpeakButton(
                  text: [widget.title, widget.body].where((part) => part.trim().isNotEmpty).join('\n'),
                  copy: voiceCopyZh,
                  controlKey: 'voice-speak-manual-confirm',
                ),
                CheckboxListTile(
                  key: const ValueKey('manual-ai-check'),
                  value: _aiChecked,
                  onChanged: (value) => setState(() => _aiChecked = value ?? false),
                  title: const Text('我已确认正文和封面保留「AI 生成」标识'),
                  controlAffinity: ListTileControlAffinity.leading,
                ),
                CheckboxListTile(
                  key: const ValueKey('manual-published-check'),
                  value: _publishedChecked,
                  onChanged: (value) => setState(() => _publishedChecked = value ?? false),
                  title: const Text('已确认发布'),
                  controlAffinity: ListTileControlAffinity.leading,
                ),
                TextField(
                  key: const ValueKey('manual-post-url'),
                  controller: _urlController,
                  decoration: const InputDecoration(hintText: '作品链接，请粘贴完整安全链接', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  key: const ValueKey('manual-confirm-submit'),
                  onPressed: _aiChecked && _publishedChecked
                      ? () => Navigator.of(context).pop(_urlController.text.trim())
                      : null,
                  child: const Text('确认已发布'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
