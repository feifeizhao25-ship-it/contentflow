import '../../core/illustrated.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import '../../core/error_text.dart';
import '../create/platform_cover.dart';
import '../publish/manual_schedule.dart';
import '../voice/voice.dart';
import 'package:contentflow_cn/core/friendly_error.dart';

/// Saved content-pack drafts (what "Save to content pack" creates), shown on the Assets tab.
class DraftsView extends ConsumerWidget {
  const DraftsView({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final drafts = ref.watch(contentDraftsProvider);
    return drafts.when(
      loading: () => const CfLoading(),
      error: (e, _) => Center(
        key: const ValueKey('drafts-error'),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.cloud_off, size: 48, color: Colors.grey.shade400),
            const SizedBox(height: 12),
            Text(friendlyError(e, fallback: '草稿加载失败，请稍后重试'), style: TextStyle(color: Colors.grey.shade700)),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: () => ref.invalidate(contentDraftsProvider),
              child: const Text('重试'),
            ),
          ],
        ),
      ),
      data: (items) {
        if (items.isEmpty) {
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(contentDraftsProvider),
            child: ListView(
              key: const ValueKey('drafts-empty'),
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                const SizedBox(height: 40),
                const CfEmptyState(
                  asset: 'assets/images/cf_ai_result.webp',
                  title: '还没有保存的草稿',
                  message: '在「创作」里生成内容包并点击「保存到内容包」，就会出现在这里。',
                ),
              ],
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: () async => ref.invalidate(contentDraftsProvider),
          child: ListView.separated(
            key: const ValueKey('drafts-list'),
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 100),
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, i) => _DraftCard(draft: items[i]),
          ),
        );
      },
    );
  }
}

String _plain(String text) => text
    .replaceAll(RegExp(r'[#*_`>]+'), '')
    .replaceAll(RegExp(r'-{3,}'), ' ')
    .replaceAll(RegExp(r'\s+'), ' ')
    .trim();

String _when(DateTime d) => DateFormat('yyyy-MM-dd HH:mm').format(d.toLocal());

class _DraftCard extends StatelessWidget {
  final ContentDraft draft;
  const _DraftCard({required this.draft});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final title = draft.title.trim().isEmpty ? '（无标题）' : draft.title.trim();
    final snippet = _plain(draft.body);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(12),
      elevation: 1,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          InkWell(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
            onTap: () => _openDetail(context, draft),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if ((draft.coverUrl ?? '').isNotEmpty) ...[
                    PlatformCover(url: draft.coverUrl, aspectRatio: '3:4'),
                    const SizedBox(height: 8),
                  ],
                  Text(
                    title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
                  ),
                  if (snippet.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      snippet,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                    ),
                  ],
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 4, 4),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: theme.primaryColor.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    draft.statusLabel,
                    style: TextStyle(fontSize: 11, color: theme.primaryColor),
                  ),
                ),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: theme.primaryColor.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    draft.source == 'ai' ? 'AI 生成' : '手动创建',
                    style: TextStyle(fontSize: 11, color: theme.primaryColor),
                  ),
                ),
                const Spacer(),
                Text(
                  _when(draft.createdAt),
                  style: TextStyle(fontSize: 11, color: Colors.grey.shade500),
                ),
                SpeakButton(text: draft.body, copy: voiceCopyZh, controlKey: 'voice-speak-draft-${draft.id}'),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

void _openDetail(BuildContext context, ContentDraft draft) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheetContext) => SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(sheetContext).size.height * 0.85),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      draft.title.trim().isEmpty ? '（无标题）' : draft.title.trim(),
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                    ),
                  ),
                  SpeakButton(text: draft.body, copy: voiceCopyZh, controlKey: 'voice-speak-draft-sheet-${draft.id}'),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                _when(draft.createdAt),
                style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
              ),
              const SizedBox(height: 12),
              Expanded(
                child: SingleChildScrollView(
                  child: SelectableText(
                    draft.body.isEmpty ? '（没有正文）' : draft.body,
                    style: const TextStyle(fontSize: 14, height: 1.5),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                key: ValueKey('draft-schedule-${draft.id}'),
                onPressed: () => showManualScheduleSheet(
                  context: sheetContext,
                  ensureContentId: () async => draft.id,
                ),
                icon: const Icon(Icons.event_available_outlined),
                label: const Text('加入发布排期（人工确认）'),
              ),
              const SizedBox(height: 8),
              Text(kManualScheduleNotice, style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: draft.body));
                        if (sheetContext.mounted) {
                          ScaffoldMessenger.of(sheetContext).showSnackBar(
                            const SnackBar(content: Text('已复制')),
                          );
                        }
                      },
                      icon: const Icon(Icons.copy, size: 18),
                      label: const Text('复制'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton(
                      onPressed: () => Navigator.of(sheetContext).pop(),
                      child: const Text('关闭'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
