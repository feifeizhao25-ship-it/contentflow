import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/error_text.dart';
import '../../core/providers.dart';
import '../voice/voice.dart';
import 'platform_cover.dart';

class CoverQuotePanel extends ConsumerStatefulWidget {
  final String topic;
  final String script;
  const CoverQuotePanel({super.key, required this.topic, this.script = ''});

  @override
  ConsumerState<CoverQuotePanel> createState() => _CoverQuotePanelState();
}

class _CoverQuotePanelState extends ConsumerState<CoverQuotePanel> {
  final _title = TextEditingController();
  String _platform = 'xhs';
  String _notice = '';
  bool _busy = false;
  List<Map<String, dynamic>> _images = const [];

  static const _platforms = [
    MapEntry('xhs', '小红书 3:4'),
    MapEntry('wechat_mp', '公众号 2.35:1'),
    MapEntry('douyin', '抖音 9:16'),
    MapEntry('bilibili', 'B站 16:9'),
  ];

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Future<void> _generate({required bool carousel}) async {
    final topic = (_title.text.trim().isNotEmpty ? _title.text : widget.topic).trim();
    if (topic.isEmpty) {
      setState(() => _notice = '请先填写封面上的标题或主题');
      return;
    }
    setState(() {
      _busy = true;
      _notice = '';
    });
    try {
      final api = ref.read(apiClientProvider);
      final result = carousel
          ? await api.generateQuoteCarousel(count: 3, topic: topic, script: widget.script, platform: _platform)
          : await api.generatePlatformImages(topic: topic, script: widget.script, platforms: [_platform]);
      final images = ((result['images'] as List?) ?? const [])
          .whereType<Map>()
          .map((item) => Map<String, dynamic>.from(item))
          .where((item) => '${item['url'] ?? ''}'.startsWith('data:image/'))
          .toList();
      if (!mounted) return;
      setState(() {
        _images = images;
        _notice = '${result['fallbackNotice'] ?? result['notice'] ?? (images.isEmpty ? '没有生成可显示的封面' : '封面已生成，图上带有「AI 生成」标注')}';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = friendlyError(error, fallback: '封面生成失败，请稍后重试'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey('cover-quote-panel'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('封面与金句轮播', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          const Text('按平台规范尺寸生成。未配置生图密钥时使用本地排版，并明示状态。每张图都带「AI 生成」标注。', style: TextStyle(fontSize: 12, height: 1.45)),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _title,
                  decoration: const InputDecoration(hintText: '叠在封面上的标题', border: OutlineInputBorder()),
                ),
              ),
              VoiceMicButton(controller: _title, copy: voiceCopyZh, controlKey: 'voice-mic-cover-title'),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            children: [
              for (final platform in _platforms)
                ChoiceChip(
                  label: Text(platform.value),
                  selected: _platform == platform.key,
                  onSelected: _busy ? null : (_) => setState(() => _platform = platform.key),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            children: [
              FilledButton(onPressed: _busy ? null : () => _generate(carousel: false), child: const Text('生成平台封面')),
              OutlinedButton(onPressed: _busy ? null : () => _generate(carousel: true), child: const Text('生成金句轮播')),
            ],
          ),
          if (_notice.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(_notice, key: const ValueKey('cover-quote-notice')),
            SpeakButton(text: _notice, copy: voiceCopyZh, controlKey: 'voice-speak-cover-notice'),
          ],
          if (_images.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text('还没有生成封面。这里只显示真实图片，不会使用占位图。', style: TextStyle(fontSize: 12)),
            )
          else
            ..._images.map((image) => Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: PlatformCover(
                    url: '${image['url']}',
                    aspectRatio: '${image['aspectRatio'] ?? '3:4'}',
                    label: '${image['aiGeneratedLabel'] ?? 'AI 生成'}',
                  ),
                )),
        ],
      ),
    );
  }
}
