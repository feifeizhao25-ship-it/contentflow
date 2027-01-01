import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/app_theme.dart';
import '../../core/error_text.dart';
import '../../core/illustrated.dart';
import '../../core/t1_widgets.dart';
import '../../core/providers.dart';
import '../../data/workspace_models.dart';
import '../workspace/workspace_chrome.dart';

class InboxScreen extends ConsumerStatefulWidget {
  const InboxScreen({super.key});

  @override
  ConsumerState<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends ConsumerState<InboxScreen> {
  String _platform = '';
  String _status = '';
  String _kind = '';
  InboxBoard? _board;
  String _error = '';
  bool _loading = true;
  final _csv = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _csv.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final board = await ref.read(apiClientProvider).listInbox(
            platform: _platform,
            status: _status,
            kind: _kind,
          );
      if (!mounted) return;
      setState(() {
        _board = board;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = friendlyError(error, fallback: '收件箱暂时无法加载');
      });
    }
  }

  Future<void> _importCsv() async {
    try {
      final notice = await ref.read(apiClientProvider).importInboxCsv(_csv.text);
      if (!mounted) return;
      _csv.clear();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(notice)));
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = friendlyError(error, fallback: '导入失败，请检查表格内容'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final board = _board;
    return WorkspacePage(
      title: '互动收件箱',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(0, 8, 0, 32),
                children: [
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16),
                    child: WorkspaceBanner(
                      asset: 'assets/images/cf_empty_tasks.webp',
                      title: '跨平台互动收件箱',
                      subtitle: '汇总评论与私信。回复只保存草稿，必须由你在对应平台人工确认后发出。',
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const T1IconTile(icon: Icons.mark_chat_unread_rounded),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            kInboxAutoSendRefusal,
                            key: const ValueKey('inbox-no-autosend'),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: AppColors.muted(context), height: 1.5),
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (_error.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Text(_error, key: const ValueKey('inbox-error'), style: const TextStyle(color: Color(0xFFB91C1C))),
                    ),
                  if (board != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _stat('未读', board.unread),
                          _stat('待回复', board.pending),
                          _stat('高意向', board.highIntent),
                          _stat('当前列表', board.total),
                        ],
                      ),
                    ),
                  WorkspaceFilterBar(
                    options: const [
                      ('', '全部平台'),
                      ('wechat_mp', '公众号'),
                      ('xhs', '小红书'),
                      ('douyin', '抖音'),
                      ('bilibili', 'B站'),
                      ('shipinhao', '视频号'),
                      ('kuaishou', '快手'),
                      ('zhihu', '知乎'),
                      ('baijiahao', '百家号'),
                    ],
                    value: _platform,
                    onChanged: (value) {
                      setState(() => _platform = value);
                      _load();
                    },
                  ),
                  const SizedBox(height: 8),
                  WorkspaceFilterBar(
                    options: const [('', '全部状态'), ('unread', '未读'), ('pending_reply', '待回复'), ('replied', '已回复'), ('archived', '已归档')],
                    value: _status,
                    onChanged: (value) {
                      setState(() => _status = value);
                      _load();
                    },
                  ),
                  const SizedBox(height: 8),
                  WorkspaceFilterBar(
                    options: const [('', '全部类型'), ('comment', '评论'), ('dm', '私信')],
                    value: _kind,
                    onChanged: (value) {
                      setState(() => _kind = value);
                      _load();
                    },
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('导入真实互动', style: TextStyle(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 4),
                        const Text('粘贴表格内容。表头需包含平台、类型、正文。这里不会展示示例评论。'),
                        const SizedBox(height: 8),
                        TextField(
                          key: const ValueKey('inbox-csv'),
                          controller: _csv,
                          minLines: 3,
                          maxLines: 6,
                          decoration: const InputDecoration(
                            hintText: '平台,类型,作者,正文,发生时间',
                            border: OutlineInputBorder(),
                          ),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          key: const ValueKey('inbox-import'),
                          onPressed: _importCsv,
                          child: const Text('导入表格'),
                        ),
                      ],
                    ),
                  ),
                  if (board != null && board.items.isEmpty)
                    CfEmptyState(
                      asset: 'assets/images/cf_empty_tasks.webp',
                      title: '还没有互动记录',
                      message: board.emptyNotice.isEmpty
                          ? '还没有导入任何评论或私信。请上传表格，或由浏览器助手、桌面矩阵助手同步你主动采集的互动。这里不会展示示例评论。'
                          : board.emptyNotice,
                    )
                  else if (board != null)
                    for (final item in board.items)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                        child: Material(
                          color: AppColors.card(context),
                          borderRadius: BorderRadius.circular(16),
                          child: ListTile(
                            title: Text(item.authorName),
                            subtitle: Text('${item.platformName} · ${item.kindLabel} · ${item.statusLabel}\n${item.body}', maxLines: 3, overflow: TextOverflow.ellipsis),
                            isThreeLine: true,
                            onTap: () async {
                              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InboxDetailScreen(item: item)));
                              if (mounted) _load();
                            },
                          ),
                        ),
                      ),
                ],
              ),
            ),
    );
  }

  Widget _stat(String label, int value) {
    return Container(
      width: 150,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppColors.card(context), borderRadius: BorderRadius.circular(12)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(color: AppColors.muted(context))),
          Text('$value', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}

class InboxDetailScreen extends ConsumerStatefulWidget {
  const InboxDetailScreen({super.key, required this.item});
  final InboxItem item;

  @override
  ConsumerState<InboxDetailScreen> createState() => _InboxDetailScreenState();
}

class _InboxDetailScreenState extends ConsumerState<InboxDetailScreen> {
  late InboxItem _item = widget.item;
  final _draft = TextEditingController();
  String _notice = '';
  String _error = '';
  bool _busy = false;

  @override
  void dispose() {
    _draft.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action, String fallback) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await action();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = friendlyError(error, fallback: fallback));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return WorkspacePage(
      title: '互动详情',
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          Text('${_item.platformName} · ${_item.kindLabel} · ${_item.statusLabel} · ${_item.intentLabel}',
              style: TextStyle(color: AppColors.muted(context))),
          const SizedBox(height: 8),
          Text(_item.authorName, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Text(_item.body, style: const TextStyle(height: 1.6)),
          const SizedBox(height: 12),
          Text(kInboxAutoSendRefusal, key: const ValueKey('inbox-detail-no-autosend'), style: const TextStyle(height: 1.5)),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _run(() async {
                          final next = await ref.read(apiClientProvider).markInboxRead(_item.id);
                          if (mounted) setState(() => _item = next);
                        }, '标记已读失败'),
                child: const Text('标为已读'),
              ),
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _run(() async {
                          final next = await ref.read(apiClientProvider).markInboxIntent(_item.id, 'high_intent');
                          if (mounted) setState(() => _item = next);
                        }, '标记意向失败'),
                child: const Text('标为高意向'),
              ),
              FilledButton(
                key: const ValueKey('inbox-draft'),
                onPressed: _busy
                    ? null
                    : () => _run(() async {
                          final draft = await ref.read(apiClientProvider).createInboxReplyDraft(_item.id);
                          if (!mounted) return;
                          setState(() {
                            _draft.text = draft.draft;
                            _notice = draft.sendNotice;
                          });
                        }, '草稿生成失败'),
                child: const Text('生成回复草稿'),
              ),
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _run(() async {
                          final next = await ref.read(apiClientProvider).markInboxReplied(_item.id);
                          if (mounted) setState(() => _item = next);
                        }, '标记已回复失败'),
                child: const Text('标记已回复'),
              ),
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _run(() async {
                          final next = await ref.read(apiClientProvider).archiveInbox(_item.id);
                          if (mounted) setState(() => _item = next);
                        }, '归档失败'),
                child: const Text('归档'),
              ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            key: const ValueKey('inbox-draft-editor'),
            controller: _draft,
            minLines: 4,
            maxLines: 8,
            decoration: const InputDecoration(labelText: '回复草稿，可人工修改', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 8),
          FilledButton.tonal(
            key: const ValueKey('inbox-save-draft'),
            onPressed: _busy
                ? null
                : () => _run(() async {
                      final draft = await ref.read(apiClientProvider).saveInboxReplyDraft(_item.id, _draft.text);
                      if (!mounted) return;
                      setState(() {
                        _draft.text = draft.draft;
                        _notice = '草稿已保存。${draft.sendNotice}';
                      });
                    }, '草稿保存失败'),
            child: const Text('保存修改后的草稿'),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            key: const ValueKey('inbox-copy'),
            onPressed: _draft.text.trim().isEmpty
                ? null
                : () => _run(() async {
                      await Clipboard.setData(ClipboardData(text: _draft.text));
                      final notice = await ref.read(apiClientProvider).markInboxCopied(_item.id);
                      if (mounted) setState(() => _notice = notice);
                    }, '复制失败'),
            child: const Text('复制草稿'),
          ),
          if (_notice.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_notice, style: const TextStyle(height: 1.5))),
          if (_error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error, key: const ValueKey('inbox-detail-error'), style: const TextStyle(color: Color(0xFFB91C1C))),
            ),
        ],
      ),
    );
  }
}
