import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/authenticated_media.dart';
import '../../core/error_text.dart';
import '../../core/providers.dart';
import '../../data/api_exception.dart';
import '../../data/models.dart';

const _notice = '不列入会员，单独计费，单条最长 20 秒';
const _payment = '当前为模拟支付，未接入真实扣款';
const _label = '本视频由 AI 生成';

const _durations = <({int seconds, double price, String sku})>[
  (seconds: 6, price: 3.9, sku: 'single_6s'),
  (seconds: 10, price: 5.9, sku: 'single_10s'),
  (seconds: 15, price: 8.9, sku: 'single_15s'),
  (seconds: 20, price: 11.9, sku: 'single_20s'),
];

const _packs = <({String sku, String name, int seconds, double price, int days})>[
  (sku: 'pack_60s', name: '视频加油包 A', seconds: 60, price: 29.9, days: 90),
  (sku: 'pack_200s', name: '视频加油包 B', seconds: 200, price: 89, days: 180),
];

const _platforms = <({String name, String? ratio})>[
  (name: '抖音', ratio: '9:16'),
  (name: '视频号', ratio: '9:16'),
  (name: '小红书', ratio: '9:16'),
  (name: '公众号', ratio: '16:9'),
  (name: 'B站', ratio: '16:9'),
  (name: '知乎', ratio: '16:9'),
  (name: '微博', ratio: null),
];

class AiShortVideoSection extends ConsumerStatefulWidget {
  final String? contentId;
  final String? promptHint;
  final bool compact;

  const AiShortVideoSection({super.key, this.contentId, this.promptHint, this.compact = false});

  @override
  ConsumerState<AiShortVideoSection> createState() => _AiShortVideoSectionState();
}

class _AiShortVideoSectionState extends ConsumerState<AiShortVideoSection> {
  late final TextEditingController _prompt = TextEditingController(text: widget.promptHint ?? '');
  int _seconds = 6;
  String _platform = '抖音';
  String _aspect = '9:16';
  bool _busy = false;
  late bool _expanded = !widget.compact;

  @override
  void dispose() {
    _prompt.dispose();
    super.dispose();
  }

  String get _ratio {
    final locked = _platforms.firstWhere((item) => item.name == _platform).ratio;
    return locked ?? _aspect;
  }

  double get _price => _durations.firstWhere((item) => item.seconds == _seconds).price;

  Future<void> _reload() async {
    ref.invalidate(videoWalletProvider);
    ref.invalidate(videoJobsProvider);
    ref.invalidate(assetsProvider);
    try {
      await Future.wait([
        ref.read(videoWalletProvider.future),
        ref.read(videoJobsProvider.future),
      ]);
    } catch (_) {
      // 失败态由界面上的重试按钮继续展示，不把异常抛到页面外。
    }
  }

  Future<void> _purchase(String sku) async {
    try {
      await ref.read(apiClientProvider).purchaseVideo(sku);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已记入视频秒数，未发生真实扣款')));
      await _reload();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendlyError(error))));
    }
  }

  Future<void> _openPurchase() async {
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) {
        return SafeArea(
          child: ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
            children: [
              const Text('购买视频时长', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              const Text(_payment),
              const SizedBox(height: 4),
              const Text(_notice),
              const SizedBox(height: 12),
              for (final item in _durations)
                ListTile(
                  title: Text('${item.seconds} 秒 ¥${item.price}'),
                  onTap: () {
                    Navigator.pop(context);
                    _purchase(item.sku);
                  },
                ),
              for (final item in _packs)
                ListTile(
                  title: Text('${item.name} ${item.seconds} 秒 ¥${item.price}'),
                  subtitle: Text('有效期 ${item.days} 天，单条不超过 20 秒'),
                  onTap: () {
                    Navigator.pop(context);
                    _purchase(item.sku);
                  },
                ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _generate() async {
    final text = _prompt.text.trim();
    if (text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('请填写视频描述')));
      return;
    }
    final agreed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('确认生成短视频'),
        content: Text('本次 $_seconds 秒，单条参考价 ¥$_price，将从单独的视频秒数余额扣除 $_seconds 秒。$_notice'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('确认费用并生成')),
        ],
      ),
    );
    if (!mounted || agreed != true) return;
    setState(() => _busy = true);
    try {
      await ref.read(apiClientProvider).generateVideo(
            prompt: text,
            durationSeconds: _seconds,
            platform: _platform,
            aspectRatio: _ratio,
            contentId: widget.contentId,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('短视频已提交')));
      await _reload();
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.message)));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(friendlyError(error))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final wallet = ref.watch(videoWalletProvider);
    final jobs = ref.watch(videoJobsProvider);
    final locked = _platforms.firstWhere((item) => item.name == _platform).ratio;
    if (widget.compact && !_expanded) {
      return Card(
        margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: ListTile(
          key: const ValueKey('ai-short-video-banner'),
          title: const Text('AI 短视频', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('单独计费，点开后再购买或生成'),
          trailing: const Icon(Icons.expand_more),
          onTap: () => setState(() => _expanded = true),
        ),
      );
    }
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(child: Text('AI 短视频（≤20 秒·单独计费）', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800))),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(999)),
                child: const Text('草稿，待主人定', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF92400E))),
              ),
                if (widget.compact)
                  IconButton(
                    tooltip: '收起',
                    onPressed: () => setState(() => _expanded = false),
                    icon: const Icon(Icons.expand_less),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(999),
              ),
              child: const Text('不列入会员，单独计费', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
            ),
            const SizedBox(height: 8),
            const Text(_notice, style: TextStyle(fontSize: 12, height: 1.4)),
            const SizedBox(height: 8),
            wallet.when(
              data: (value) => Text('视频秒数余额 ${value.balanceSeconds} 秒'),
              loading: () => const Text('正在读取视频余额'),
              error: (error, _) => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(friendlyError(error, fallback: '服务暂不可用，点击重试')),
                  TextButton(
                    key: const ValueKey('ai-short-video-retry'),
                    onPressed: _reload,
                    child: const Text('重试'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _prompt,
              minLines: 2,
              maxLines: 4,
              maxLength: 1500,
              buildCounter: (context, {required currentLength, required isFocused, maxLength}) {
                final left = (maxLength ?? 1500) - currentLength;
                return Text('还可输入 $left 字', style: const TextStyle(fontSize: 12, color: Colors.black54));
              },
              decoration: const InputDecoration(
                labelText: '视频描述',
                hintText: '描述画面里的场景、主体和光线',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final item in _durations)
                  ChoiceChip(
                    label: Text('${item.seconds} 秒 ¥${item.price}（草稿，待主人定）'),
                    selected: _seconds == item.seconds,
                    onSelected: (_) => setState(() => _seconds = item.seconds),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final item in _platforms)
                  ChoiceChip(
                    label: Text(item.name),
                    selected: _platform == item.name,
                    onSelected: (_) => setState(() {
                      _platform = item.name;
                      if (item.ratio != null) _aspect = item.ratio!;
                    }),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: [
                ChoiceChip(
                  label: const Text('9:16 竖屏'),
                  selected: _ratio == '9:16',
                  onSelected: locked == null ? (_) => setState(() => _aspect = '9:16') : null,
                ),
                ChoiceChip(
                  label: const Text('16:9 横屏'),
                  selected: _ratio == '16:9',
                  onSelected: locked == null ? (_) => setState(() => _aspect = '16:9') : null,
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                OutlinedButton(onPressed: _busy ? null : _openPurchase, child: const Text('购买时长')),
                const SizedBox(width: 8),
                FilledButton(onPressed: _busy ? null : _generate, child: Text(_busy ? '生成中' : '生成短视频')),
              ],
            ),
            jobs.when(
              data: (items) => Column(
                children: [for (final job in items) _VideoCard(job: job)],
              ),
              loading: () => const SizedBox.shrink(),
              error: (_, _) => const SizedBox.shrink(),
            ),
          ],
        ),
      ),
    );
  }
}

class _VideoCard extends StatelessWidget {
  final VideoJob job;

  const _VideoCard({required this.job});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _poster(job.posterUrl),
          const SizedBox(height: 6),
          Text('${job.durationSeconds} 秒 · ${job.aspectRatio} · ${job.statusLabel}'),
          Text(job.aiGeneratedLabel.isEmpty ? _label : job.aiGeneratedLabel, style: const TextStyle(fontSize: 12)),
          if ((job.playbackUrl ?? job.videoUrl ?? '').isNotEmpty)
            TextButton(
              onPressed: () => Clipboard.setData(ClipboardData(text: job.playbackUrl ?? job.videoUrl!)),
              child: const Text('复制视频地址'),
            ),
        ],
      ),
    );
  }

  Widget _poster(String? url) {
    if (url == null || url.isEmpty) return const SizedBox.shrink();
    if (url.startsWith('data:image')) {
      final comma = url.indexOf(',');
      if (comma > 0) {
        try {
          return ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.memory(base64Decode(url.substring(comma + 1)), height: 140, width: double.infinity, fit: BoxFit.cover),
          );
        } catch (_) {
          return const SizedBox.shrink();
        }
      }
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: AppNetworkImage(url: url, height: 140, width: double.infinity, fit: BoxFit.cover),
    );
  }
}
