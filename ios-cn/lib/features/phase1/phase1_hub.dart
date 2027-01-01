import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/error_text.dart';
import '../../core/cn_format.dart';

import '../../core/providers.dart';
import '../voice/voice.dart';
import '../compliance/compliance_library_screen.dart';

class Phase1HubScreen extends ConsumerStatefulWidget {
  const Phase1HubScreen({super.key});

  @override
  ConsumerState<Phase1HubScreen> createState() => _Phase1HubScreenState();
}

class _Phase1HubScreenState extends ConsumerState<Phase1HubScreen> {
  final _appId = TextEditingController();
  final _secret = TextEditingController();
  final _rewrite = TextEditingController();
  final _csv = TextEditingController(text: '任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝\n');
  final _taskId = TextEditingController();
  final _views = TextEditingController();
  final _likes = TextEditingController();
  final _topic = TextEditingController();
  final _storyBody = TextEditingController();
  String _notice = '';
  String _roiStatus = '';
  Map<String, dynamic>? _roi;
  Map<String, dynamic>? _topics;
  Map<String, dynamic>? _preview;
  Map<String, dynamic>? _board;
  String _packId = 'general';
  List<dynamic> _packs = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final api = ref.read(apiClientProvider);
    try {
      final pack = await api.getCompliancePack();
      final roi = await api.getRoiBoard();
      final topics = await api.getNextTopics();
      if (!mounted) return;
      setState(() {
        _packId = '${pack['packId'] ?? 'general'}';
        _packs = (pack['packs'] as List?) ?? const [];
        _roi = roi;
        _topics = topics;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = friendlyError(error, fallback: '暂时无法读取工作台数据'));
    }
  }

  double _barValue(dynamic views, List<dynamic> rows) {
    final current = (views is num) ? views.toDouble() : 0;
    var max = 1.0;
    for (final row in rows) {
      final value = row is Map ? row['views'] : 0;
      if (value is num && value.toDouble() > max) max = value.toDouble();
    }
    return (current / max).clamp(0, 1);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('分发与复盘')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_notice.isNotEmpty) Text(_notice, style: const TextStyle(color: Colors.orange)),
          const Text('公众号开发者凭证', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text('应用密钥加密保存，页面不会回显。校验失败会给出中文原因。'),
          TextField(controller: _appId, decoration: const InputDecoration(labelText: '公众号应用编号', border: OutlineInputBorder())),
          TextField(controller: _secret, obscureText: true, decoration: const InputDecoration(labelText: '公众号应用密钥', border: OutlineInputBorder())),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: () async {
              try {
                await ref.read(apiClientProvider).bindWechatCredentials(_appId.text.trim(), _secret.text.trim());
                _secret.clear();
                setState(() => _notice = '公众号凭证已校验并加密保存');
              } catch (error) {
                setState(() => _notice = friendlyError(error, fallback: '公众号凭证校验没有成功'));
              }
            },
            child: const Text('校验并保存凭证'),
          ),
          const Divider(height: 32),
          const Text('行业合规规则包', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Wrap(
            spacing: 8,
            children: [
              for (final pack in _packs)
                ChoiceChip(
                  label: Text('${pack['name']}'),
                  selected: _packId == pack['id'],
                  onSelected: (_) async {
                    await ref.read(apiClientProvider).setCompliancePack('${pack['id']}');
                    setState(() => _packId = '${pack['id']}');
                  },
                ),
            ],
          ),
          TextField(
            controller: _rewrite,
            maxLines: 4,
            decoration: const InputDecoration(labelText: '待检查正文，可语音输入'),
          ),
          VoiceMicButton(controller: _rewrite, copy: voiceCopyZh),
          SpeakButton(text: _rewrite.text, copy: voiceCopyZh, controlKey: 'voice-speak-rewrite'),
          FilledButton(
            onPressed: () async {
              try {
                final preview = await ref.read(apiClientProvider).previewComplianceRewrite(_rewrite.text);
                setState(() => _preview = preview);
              } catch (error) {
                setState(() => _notice = friendlyError(error, fallback: '改写没有成功'));
              }
            },
            child: const Text('一键合规改写'),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            key: const ValueKey('open-compliance-library'),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ComplianceLibraryScreen())),
            child: const Text('合规档案与自定义词库'),
          ),
          if (_preview != null) ...[
            Text('${_preview!['notice'] ?? ''}'),
            Text('${_preview!['rewritten'] ?? ''}'),
            SpeakButton(text: '${_preview!['rewritten'] ?? ''}', copy: voiceCopyZh, controlKey: 'voice-speak-rewritten'),
            TextButton(
              onPressed: () => setState(() => _rewrite.text = '${_preview!['rewritten'] ?? ''}'),
              child: const Text('采纳改写'),
            ),
          ],
          const Divider(height: 32),
          const Text('跨平台回流', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Text('${_roi?['notice'] ?? '正在读取回流数据'}'),
          if (_roi?['available'] == true)
            for (final row in (_roi?['platforms'] as List? ?? const []))
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${row['platformName'] ?? platformName('${row['platform'] ?? ''}')}：阅读或播放 ${row['views']}，点赞 ${row['likes']}，评论 ${row['comments']}，收藏 ${row['saves']}，分享 ${row['shares']}'),
                    const SizedBox(height: 4),
                    LinearProgressIndicator(value: _barValue(row['views'], _roi?['platforms'] as List? ?? const [])),
                  ],
                ),
              ),
          if (_roi?['available'] == true) ...[
            const Text('单篇多平台排行', style: TextStyle(fontWeight: FontWeight.bold)),
            for (final row in (_roi?['ranking'] as List? ?? const []))
              Text('${row['title']} · ${row['views']} · ${rankingPlatformNames(row['platforms'], row['platformNames'])}'),
          ],
          const Text('下一篇选题建议', style: TextStyle(fontWeight: FontWeight.bold)),
          Text('${_topics?['notice'] ?? ''}'),
          if (_topics?['available'] == true)
            for (final row in (_topics?['topics'] as List? ?? const []))
              Text('${row['title']}：${row['reason']}'),
          const Text('仅支持对已标记发布的任务回填指标。待手动发布的任务需要先确认已经发出。'),
          TextField(controller: _taskId, decoration: const InputDecoration(labelText: '任务编号')),
          TextField(controller: _views, decoration: const InputDecoration(labelText: '阅读或播放'), keyboardType: TextInputType.number),
          TextField(controller: _likes, decoration: const InputDecoration(labelText: '点赞'), keyboardType: TextInputType.number),
          FilledButton(
            key: const ValueKey('save-roi'),
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              try {
                await ref.read(apiClientProvider).recordEngagement({
                  'taskId': _taskId.text.trim(),
                  'views': int.tryParse(_views.text.trim()) ?? 0,
                  'likes': int.tryParse(_likes.text.trim()) ?? 0,
                });
                const message = '已保存真实指标，同一任务再次提交会覆盖上次数字';
                setState(() {
                  _notice = message;
                  _roiStatus = message;
                });
                if (!mounted) return;
                messenger.showSnackBar(const SnackBar(content: Text(message)));
                await _load();
              } catch (error) {
                final message = friendlyError(error, fallback: '录入没有成功');
                setState(() {
                  _notice = message;
                  _roiStatus = message;
                });
                if (!mounted) return;
                messenger.showSnackBar(SnackBar(content: Text(message)));
              }
            },
            child: const Text('保存本条指标'),
          ),
          if (_roiStatus.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(_roiStatus, key: const ValueKey('roi-inline-status')),
            ),
          TextField(controller: _csv, maxLines: 4, decoration: const InputDecoration(labelText: '粘贴表格文本真实指标')),
          FilledButton(
            onPressed: () async {
              try {
                final result = await ref.read(apiClientProvider).importEngagementCsv(_csv.text);
                setState(() => _notice = '${result['notice'] ?? '导入完成'}');
                await _load();
              } catch (error) {
                setState(() => _notice = friendlyError(error, fallback: '导入没有成功'));
              }
            },
            child: const Text('导入真实指标'),
          ),
          const Divider(height: 32),
          const Text('多镜头分镜', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          TextField(controller: _topic, decoration: const InputDecoration(labelText: '分镜主题')),
          VoiceMicButton(controller: _topic, copy: voiceCopyZh),
          TextField(controller: _storyBody, maxLines: 4, decoration: const InputDecoration(labelText: '原文正文，分镜必须按这段内容来写')),
          VoiceMicButton(controller: _storyBody, copy: voiceCopyZh),
          FilledButton(
            onPressed: () async {
              try {
                final board = await ref.read(apiClientProvider).createStoryboard(_topic.text.trim(), 'douyin', body: _storyBody.text.trim());
                setState(() => _board = board);
              } catch (error) {
                setState(() => _notice = friendlyError(error, fallback: '分镜没有生成成功'));
              }
            },
            child: const Text('生成分镜脚本'),
          ),
          if (_board != null)
            for (final shot in (_board?['shots'] as List? ?? const []))
              Card(
                child: ListTile(
                  title: Text('镜头 ${shot['index']} · ${shot['durationSeconds']} 秒'),
                  subtitle: Text('画面：${shot['visual']}\n口播：${shot['voiceover']}\n字幕：${shot['subtitle']}'),
                  trailing: SpeakButton(text: '${shot['voiceover'] ?? ''}', copy: voiceCopyZh, controlKey: 'voice-speak-shot-${shot['index']}'),
                ),
              ),
        ],
      ),
    );
  }
}
