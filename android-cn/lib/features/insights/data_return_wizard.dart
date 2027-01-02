import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/error_text.dart';
import '../../core/providers.dart';

class DataReturnWizard extends ConsumerStatefulWidget {
  const DataReturnWizard({super.key});

  @override
  ConsumerState<DataReturnWizard> createState() => _DataReturnWizardState();
}

class _DataReturnWizardState extends ConsumerState<DataReturnWizard> {
  final _csv = TextEditingController(text: '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝\n');
  String _notice = '还没有回填的平台数据。下面三条路径都只导入真实指标，不会编造看板数字。';
  List<dynamic> _paths = const [];
  Map<String, dynamic>? _roi;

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
    try {
      final api = ref.read(apiClientProvider);
      final guide = await api.getReturnGuide();
      final roi = await api.getRoiBoard();
      if (!mounted) return;
      setState(() {
        _paths = (guide['paths'] as List?) ?? const [];
        _notice = '${guide['emptyNotice'] ?? _notice}';
        _roi = roi;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = friendlyError(error, fallback: '数据回流向导暂时无法加载'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final available = _roi?['available'] == true;
    final platforms = (_roi?['platforms'] as List?) ?? const [];
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('数据回流向导', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          if (_notice.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(_notice, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13.5, color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ],
          if (!available)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('暂无回流数据，导入表格后即可查看复盘。', style: TextStyle(fontSize: 13.5, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            ),
          if (available)
            for (final row in platforms)
              if (row is Map)
                Text('${row['platformName'] ?? '平台'}：阅读或播放 ${row['views'] ?? 0}，点赞 ${row['likes'] ?? 0}，评论 ${row['comments'] ?? 0}'),
          for (final path in _paths)
            if (path is Map)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${path['title']}（${path['status']}）', style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text('${path['detail'] ?? ''}'),
                    Text('${path['action'] ?? ''}'),
                  ],
                ),
              ),
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              await Clipboard.setData(const ClipboardData(text: '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝\n'));
              if (!mounted) return;
              messenger.showSnackBar(const SnackBar(content: Text('已复制标准表格表头，请按真实指标填写后导入')));
            },
            child: const Text('复制标准表格模板'),
          ),
          TextField(controller: _csv, maxLines: 4, decoration: const InputDecoration(labelText: '粘贴已填写的真实指标')),
          FilledButton(
            onPressed: () async {
              try {
                final result = await ref.read(apiClientProvider).importEngagementCsv(_csv.text);
                if (!mounted) return;
                setState(() => _notice = '${result['notice'] ?? '导入完成'}');
                await _load();
              } catch (error) {
                if (!mounted) return;
                setState(() => _notice = friendlyError(error, fallback: '导入没有成功'));
              }
            },
            child: const Text('导入真实指标'),
          ),
        ],
      ),
    );
  }
}
