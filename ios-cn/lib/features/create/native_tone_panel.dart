import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers.dart';
import '../../core/error_text.dart';

class NativeTonePanel extends ConsumerStatefulWidget {
  final String text;
  final String topic;
  final String title;
  final List<String> platforms;

  const NativeTonePanel({
    super.key,
    required this.text,
    required this.topic,
    required this.title,
    required this.platforms,
  });

  @override
  ConsumerState<NativeTonePanel> createState() => _NativeTonePanelState();
}

class _NativeTonePanelState extends ConsumerState<NativeTonePanel> {
  bool _busy = false;
  String _notice = '';
  Map<String, dynamic>? _score;
  List<dynamic> _variants = const [];
  Map<String, dynamic>? _report;

  Future<void> _rewrite() async {
    setState(() {
      _busy = true;
      _notice = '';
    });
    try {
      final result = await ref.read(apiClientProvider).rewriteNativeTone(
            text: widget.text,
            platforms: widget.platforms,
            topic: widget.topic,
            title: widget.title,
          );
      if (!mounted) return;
      setState(() {
        _notice = '${result['notice'] ?? '已按平台完成重写，请人工确认后再发布。'}';
        _score = result['originalScore'] is Map<String, dynamic> ? result['originalScore'] as Map<String, dynamic> : null;
        _variants = (result['variants'] as List?) ?? const [];
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = friendlyError(error, fallback: '重写暂时无法完成'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _scoreNow() async {
    setState(() {
      _busy = true;
      _notice = '';
    });
    try {
      final result = await ref.read(apiClientProvider).scoreNativeTone(
            text: widget.text,
            platform: widget.platforms.isEmpty ? 'xhs' : widget.platforms.first,
          );
      if (!mounted) return;
      setState(() => _score = result);
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = friendlyError(error, fallback: '语感评分暂时无法完成'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reportNow() async {
    setState(() {
      _busy = true;
      _notice = '';
    });
    try {
      final result = await ref.read(apiClientProvider).prePublishReport(
            text: widget.text,
            title: widget.title,
            platform: widget.platforms.isEmpty ? 'xhs' : widget.platforms.first,
          );
      if (!mounted) return;
      setState(() => _report = result);
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = friendlyError(error, fallback: '体检报告暂时无法生成'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final dimensions = (_score?['dimensions'] as List?) ?? const [];
    final items = (_report?['items'] as List?) ?? const [];
    return Container(
      key: const ValueKey('native-tone-panel'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('去 AI 味重写与平台原生语感评分', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text('按所选平台重排结构和语感，去掉常见套话。所有结果都保留人工智能生成标识，发布前请人工确认。'),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton(onPressed: _busy ? null : _rewrite, child: const Text('一键去 AI 味重写')),
              OutlinedButton(onPressed: _busy ? null : _scoreNow, child: const Text('查看平台原生语感评分')),
              OutlinedButton(onPressed: _busy ? null : _reportNow, child: const Text('生成发布前体检报告')),
            ],
          ),
          if (_notice.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_notice)),
          if (_score != null) ...[
            const SizedBox(height: 8),
            Text('${_score!['platformName'] ?? '当前平台'}语感评分：${_score!['total'] ?? 0} / 100'),
            for (final item in dimensions)
              if (item is Map)
                Text('${item['name']} ${item['score']}/${item['max']}。${item['suggestion'] ?? ''}'),
          ],
          for (final variant in _variants)
            if (variant is Map) ...[
              const SizedBox(height: 8),
              Text('${variant['platformName'] ?? ''} · ${variant['title'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w600)),
              Text('${variant['body'] ?? ''}'),
            ],
          if (_report != null) ...[
            const SizedBox(height: 12),
            Text('发布前体检报告：${_report!['overall'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w600)),
            Text('${_report!['disclaimer'] ?? ''}'),
            for (final item in items)
              if (item is Map)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('${item['category']} · ${item['status']} · ${item['title']}\n原因：${item['reason']}\n改写建议：${item['suggestion']}'),
                ),
          ],
        ],
      ),
    );
  }
}
