import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/error_text.dart';
import '../../core/providers.dart';
import '../create/create_screen.dart';
import '../voice/voice.dart';

class HotTopicsScreen extends ConsumerStatefulWidget {
  const HotTopicsScreen({super.key});

  @override
  ConsumerState<HotTopicsScreen> createState() => _HotTopicsScreenState();
}

class _HotTopicsScreenState extends ConsumerState<HotTopicsScreen> {
  final _topic = TextEditingController();
  final _source = TextEditingController();
  bool _loading = true;
  String _notice = '待签约接入授权热点源';
  List<Map<String, dynamic>> _topics = const [];
  List<Map<String, dynamic>> _ideas = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _topic.dispose();
    _source.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final api = ref.read(apiClientProvider);
      final hot = await api.getHotList();
      final ideas = await api.getTopicIdeas();
      if (!mounted) return;
      setState(() {
        _topics = hot.topics;
        _notice = hot.message.isNotEmpty ? hot.message : (hot.topics.isEmpty ? '待签约接入授权热点源' : '');
        _ideas = ideas;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _topics = const [];
        _notice = friendlyError(error, fallback: '待签约接入授权热点源');
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveManual() async {
    final text = _topic.text.trim();
    if (text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('请先填写热点或行业选题')));
      return;
    }
    try {
      await ref.read(apiClientProvider).addTopicIdea(text: text, summary: _source.text.trim());
      _topic.clear();
      await _load();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendlyError(error, fallback: '没有保存选题'))));
    }
  }

  void _toCreate(String topic) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => CreateScreen(presetTopic: topic)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('热点选题')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text('录入行业热点，一键进入创作。', style: TextStyle(fontSize: 14, height: 1.5)),
          const SizedBox(height: 12),
          if (_loading) const Center(child: CircularProgressIndicator()),
          if (!_loading && _topics.isEmpty)
            Container(
              key: const ValueKey('hot-unsigned-empty'),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(border: Border.all(color: Colors.grey.shade300), borderRadius: BorderRadius.circular(16)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(_notice.isEmpty ? '待签约接入授权热点源' : _notice, style: const TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text('可先在下方手动录入选题，不展示模拟热榜。', style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  SpeakButton(text: _notice.isEmpty ? '待签约接入授权热点源' : _notice, copy: voiceCopyZh, controlKey: 'voice-speak-hot-empty'),
                ],
              ),
            ),
          for (final topic in _topics)
            Card(
              child: ListTile(
                title: Text('${topic['topic'] ?? topic['title'] ?? ''}'),
                subtitle: Text('来源平台/机构：${topic['source'] ?? '未标明'}\n抓取时间：${topic['fetchedAt'] ?? '时间未提供'}'),
                trailing: SpeakButton(text: '${topic['topic'] ?? ''}', copy: voiceCopyZh, controlKey: 'voice-speak-hot-${topic['id']}'),
                onTap: () => _toCreate('${topic['topic'] ?? topic['title'] ?? ''}'),
              ),
            ),
          const SizedBox(height: 16),
          const Text('手动录入热点或行业选题', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: TextField(controller: _topic, decoration: const InputDecoration(hintText: '热点或行业选题', border: OutlineInputBorder()))),
              VoiceMicButton(controller: _topic, copy: voiceCopyZh, controlKey: 'voice-mic-hot-topic'),
            ],
          ),
          const SizedBox(height: 8),
          TextField(controller: _source, decoration: const InputDecoration(hintText: '来源平台或机构', border: OutlineInputBorder())),
          const SizedBox(height: 8),
          FilledButton(onPressed: _saveManual, child: const Text('保存手动选题')),
          const SizedBox(height: 16),
          if (_ideas.isEmpty)
            Container(
              key: const ValueKey('hot-topics-guide-card'),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.asset(
                        'assets/images/cf_empty_insights.webp',
                        height: 128,
                        fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => const Icon(Icons.lightbulb_outline, size: 48),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text('三步用好热点选题', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  const Text('1. 录入行业热点、门店活动或平台趋势，支持麦克风语音快速记下灵感。', style: TextStyle(fontSize: 13, height: 1.5)),
                  const SizedBox(height: 4),
                  const Text('2. 保存后点「一键进入去 AI 味创作」，自动带入主题并适配多端结构。', style: TextStyle(fontSize: 13, height: 1.5)),
                  const SizedBox(height: 4),
                  const Text('3. 不虚构模拟热榜，所有选题均来自你的真实记录或后续签约授权源。', style: TextStyle(fontSize: 13, height: 1.5)),
                ],
              ),
            ),
          for (final idea in _ideas)
            Card(
              child: ListTile(
                title: Text('${idea['text'] ?? ''}'),
                subtitle: Text('来源平台/机构：${idea['summary'] ?? '手动录入'}'),
                trailing: TextButton(
                  onPressed: () => _toCreate('${idea['summary'] ?? idea['text'] ?? ''}'),
                  child: const Text('一键进入去 AI 味创作'),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
