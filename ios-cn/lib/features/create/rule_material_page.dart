import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers.dart';
import '../../data/api_exception.dart';

/// 横幅用这句真实状态。审核人留空，不展示接口里的姓名。
const String kRuleMaterialUnreviewedBanner = '规则资料尚未经人工审核';

class RuleMaterialCardData {
  final String name;
  final String stateLabel;
  final String effectiveDate;
  final String checkedDate;
  final String? sourceUrl;

  const RuleMaterialCardData({
    required this.name,
    required this.stateLabel,
    required this.effectiveDate,
    required this.checkedDate,
    this.sourceUrl,
  });
}

class RuleMaterialView {
  final bool needsReview;
  final String notice;
  final String ruleSetVersion;
  final bool unreviewed;
  final List<RuleMaterialCardData> sources;

  const RuleMaterialView({
    required this.needsReview,
    required this.notice,
    required this.ruleSetVersion,
    required this.unreviewed,
    required this.sources,
  });
}

String ruleMaterialStateLabel(String? state) {
  switch (state) {
    case 'unreviewed':
    case 'pending_review':
      return '待审核';
    case 'stale':
      return '已超过核对期限';
    case 'invalid':
      return '字段无法读取';
    case 'due_soon':
      return '即将到期';
    case 'current':
      return '在核对期限内';
    default:
      return '状态未知';
  }
}

String _dateOrEmpty(Object? raw) {
  if (raw is! String) return '';
  final text = raw.trim();
  if (text.length < 10) return '';
  final day = text.substring(0, 10);
  return RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(day) ? day : '';
}

String? _httpUrl(Object? raw) {
  if (raw is! String) return null;
  final text = raw.trim();
  if (text.startsWith('https://') || text.startsWith('http://')) return text;
  return null;
}

/// 只保留界面要用的字段。checkedBy / reviewed_by 一律丢掉。
RuleMaterialView parseRuleMaterial(Map<String, dynamic> json) {
  final notice = json['notice'] is String ? (json['notice'] as String).trim() : '';
  final sourcesRaw = json['sources'];
  final sources = <RuleMaterialCardData>[];
  if (sourcesRaw is List) {
    for (final item in sourcesRaw) {
      if (item is! Map) continue;
      final name = item['name'] is String ? (item['name'] as String).trim() : '';
      if (name.isEmpty) continue;
      final state = item['state'] is String ? item['state'] as String : '';
      sources.add(RuleMaterialCardData(
        name: name,
        stateLabel: ruleMaterialStateLabel(state),
        effectiveDate: _dateOrEmpty(item['publishedAt'] ?? item['published_at']),
        checkedDate: _dateOrEmpty(item['lastCheckedAt'] ?? item['last_checked_at']),
        sourceUrl: _httpUrl(item['sourceUrl'] ?? item['source_url'] ?? item['url']),
      ));
    }
  }
  final unreviewed = notice.contains('尚未经人工审核') ||
      sources.any((source) => source.stateLabel == '待审核');
  return RuleMaterialView(
    needsReview: json['needsReview'] == true || json['needs_review'] == true,
    notice: notice,
    ruleSetVersion: json['ruleSetVersion'] is String
        ? (json['ruleSetVersion'] as String).trim()
        : (json['rule_set_version'] is String ? (json['rule_set_version'] as String).trim() : ''),
    unreviewed: unreviewed,
    sources: sources,
  );
}

Widget ruleMaterialEntry(BuildContext context) {
  return Align(
    alignment: Alignment.centerLeft,
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: TextButton(
        key: const ValueKey('rule-material-entry'),
        onPressed: () {
          Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RuleMaterialPage()));
        },
        child: const Text('查看规则资料'),
      ),
    ),
  );
}

class RuleMaterialPage extends ConsumerStatefulWidget {
  const RuleMaterialPage({super.key});

  @override
  ConsumerState<RuleMaterialPage> createState() => _RuleMaterialPageState();
}

class _RuleMaterialPageState extends ConsumerState<RuleMaterialPage> {
  RuleMaterialView? _view;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final payload = await ref.read(apiClientProvider).fetchComplianceSourceStatus();
      if (!mounted) return;
      setState(() {
        _view = parseRuleMaterial(payload);
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _view = null;
        _loading = false;
        _error = error is ApiException ? error.message : '暂时无法读取规则资料状态';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final view = _view;
    return Scaffold(
      appBar: AppBar(title: const Text('规则资料')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : view == null
              ? _EmptyState(message: _error ?? '暂时无法读取规则资料状态', onRetry: _load)
              : ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    if (view.unreviewed)
                      Container(
                        key: const ValueKey('rule-material-banner'),
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFF4D6),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE0B000)),
                        ),
                        child: const Text(
                          kRuleMaterialUnreviewedBanner,
                          style: TextStyle(fontWeight: FontWeight.w700, height: 1.4),
                        ),
                      ),
                    if (view.notice.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(view.notice, style: const TextStyle(fontSize: 13, height: 1.5)),
                    ],
                    if (view.ruleSetVersion.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text('规则版本：${view.ruleSetVersion}', key: const ValueKey('rule-set-version')),
                    ],
                    const SizedBox(height: 16),
                    if (view.sources.isEmpty)
                      const Text('没有可展示的规则卡。资料仍标为待审核，审核人留空。')
                    else
                      for (final source in view.sources) _RuleCard(source: source),
                    const SizedBox(height: 12),
                    const Text(
                      '审核人留空。这些资料尚未具名审核，不能当成已经可以引用的规则。',
                      key: ValueKey('reviewer-blank'),
                      style: TextStyle(fontSize: 12, color: Colors.black54),
                    ),
                  ],
                ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _EmptyState({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(message, key: const ValueKey('rule-material-empty'), textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('重试')),
          ],
        ),
      ),
    );
  }
}

class _RuleCard extends StatelessWidget {
  final RuleMaterialCardData source;

  const _RuleCard({required this.source});

  @override
  Widget build(BuildContext context) {
    final url = source.sourceUrl;
    return Container(
      key: ValueKey('rule-card-${source.name}'),
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.black12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(source.name, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          Text(source.stateLabel),
          Text(source.effectiveDate.isEmpty ? '生效日期：没有生效日期' : '生效日期：${source.effectiveDate}'),
          Text(source.checkedDate.isEmpty ? '核对日期：还没有核对日期' : '核对日期：${source.checkedDate}'),
          const Text('审核人留空'),
          if (url != null) ...[
            const SizedBox(height: 6),
            SelectableText('出处：$url'),
            TextButton(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: url));
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('出处链接已复制')));
                }
              },
              child: const Text('复制出处'),
            ),
          ],
        ],
      ),
    );
  }
}
