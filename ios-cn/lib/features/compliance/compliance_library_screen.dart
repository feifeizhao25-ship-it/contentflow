import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/cn_format.dart';
import '../../core/error_text.dart';
import '../../core/providers.dart';

class ComplianceLibraryScreen extends ConsumerStatefulWidget {
  const ComplianceLibraryScreen({super.key});

  @override
  ConsumerState<ComplianceLibraryScreen> createState() => _ComplianceLibraryScreenState();
}

class _ComplianceLibraryScreenState extends ConsumerState<ComplianceLibraryScreen> {
  final _word = TextEditingController();
  final _replacement = TextEditingController();
  final _keyword = TextEditingController();
  String _category = '自定义';
  String _status = '';
  String _notice = '';
  bool _loading = true;
  List<dynamic> _words = const [];
  List<dynamic> _archives = const [];

  @override
  void initState() {
    super.initState();
    _reload();
  }

  @override
  void dispose() {
    _word.dispose();
    _replacement.dispose();
    _keyword.dispose();
    super.dispose();
  }

  Future<void> _reload() async {
    setState(() {
      _loading = true;
      _notice = '';
    });
    try {
      final api = ref.read(apiClientProvider);
      final words = await api.listComplianceWords();
      final archives = await api.listComplianceArchives(q: _keyword.text.trim(), status: _status);
      if (!mounted) return;
      setState(() {
        _words = (words['words'] as List?) ?? const [];
        _archives = (archives['rows'] as List?) ?? const [];
        _notice = '${archives['notice'] ?? ''}';
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _notice = friendlyError(error, fallback: '合规档案和自定义词库暂时无法加载');
      });
    }
  }

  String _wordSubtitle(dynamic item) {
    final category = '${item['category'] ?? '自定义'}';
    final replacement = '${item['replacement'] ?? ''}'.trim();
    if (replacement.isEmpty) return category;
    return '$category → $replacement';
  }

  String _statusText(String status) {
    switch (status) {
      case 'draft':
        return '草稿';
      case 'approved':
        return '已通过';
      case 'published':
        return '已发布';
      default:
        return status.isEmpty ? '未标明状态' : status;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('合规档案与词库')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_notice.isNotEmpty && !(_archives.isEmpty && _notice.trim() == '这段时间没有符合条件的合规记录。'))
                  Text(_notice, style: const TextStyle(color: Colors.orange)),
                const Text('自定义词库', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                const Text('可添加自定义敏感词，或把容易误伤的说法加入白名单。'),
                TextField(controller: _word, decoration: const InputDecoration(labelText: '词语')),
                TextField(controller: _replacement, decoration: const InputDecoration(labelText: '建议替代词，白名单可不填')),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    ChoiceChip(label: const Text('敏感词'), selected: _category == '自定义', onSelected: (_) => setState(() => _category = '自定义')),
                    ChoiceChip(label: const Text('白名单'), selected: _category == '白名单', onSelected: (_) => setState(() => _category = '白名单')),
                  ],
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: () async {
                    final messenger = ScaffoldMessenger.of(context);
                    try {
                      await ref.read(apiClientProvider).saveComplianceWord(
                            word: _word.text.trim(),
                            replacement: _replacement.text.trim(),
                            category: _category,
                          );
                      _word.clear();
                      _replacement.clear();
                      if (!mounted) return;
                      messenger.showSnackBar(const SnackBar(content: Text('已保存到自定义词库')));
                      await _reload();
                    } catch (error) {
                      if (!mounted) return;
                      final message = friendlyError(error, fallback: '保存没有成功');
                      setState(() => _notice = message);
                      messenger.showSnackBar(SnackBar(content: Text(message)));
                    }
                  },
                  child: const Text('保存词语'),
                ),
                const SizedBox(height: 8),
                if (_words.isEmpty)
                  const Text('还没有自定义词语。')
                else
                  for (final item in _words)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${item['word']}'),
                      subtitle: Text(_wordSubtitle(item)),
                      trailing: TextButton(
                        onPressed: () async {
                          final messenger = ScaffoldMessenger.of(context);
                          try {
                            await ref.read(apiClientProvider).deleteComplianceWord('${item['id']}');
                            if (!mounted) return;
                            messenger.showSnackBar(const SnackBar(content: Text('已删除')));
                            await _reload();
                          } catch (error) {
                            if (!mounted) return;
                            messenger.showSnackBar(SnackBar(content: Text(friendlyError(error, fallback: '删除没有成功'))));
                          }
                        },
                        child: const Text('删除'),
                      ),
                    ),
                const Divider(height: 32),
                const Text('合规档案', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                TextField(controller: _keyword, decoration: const InputDecoration(labelText: '标题或正文关键词')),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final item in const [('', '全部状态'), ('draft', '草稿'), ('approved', '已通过'), ('published', '已发布')])
                      ChoiceChip(
                        label: Text(item.$2),
                        selected: _status == item.$1,
                        onSelected: (_) {
                          setState(() => _status = item.$1);
                          _reload();
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                OutlinedButton(onPressed: _reload, child: const Text('按条件查看档案')),
                const SizedBox(height: 8),
                if (_archives.isEmpty)
                  const Text('这段时间没有符合条件的合规记录。')
                else
                  for (final row in _archives)
                    Card(
                      child: ListTile(
                        title: Text('${row['title'] ?? '未命名内容'}'),
                        subtitle: Text(
                          '${_statusText('${row['status'] ?? ''}')} · ${(row['platforms'] as List? ?? const []).map((item) => platformName('$item')).join('、').ifEmpty('未标明平台')} · 命中 ${row['hitCount'] ?? 0} 条',
                        ),
                      ),
                    ),
              ],
            ),
    );
  }
}

extension on String {
  String ifEmpty(String fallback) => trim().isEmpty ? fallback : this;
}
