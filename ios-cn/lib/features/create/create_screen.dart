import 'dart:async';
import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import '../../core/refresh_workspace.dart';
import 'platform_cover.dart';
import '../../data/models.dart';
import 'platform_options.dart';
import 'generate_status.dart';
import '../publish/manual_schedule.dart';
import '../voice/voice.dart';
import '../../core/error_text.dart';
import '../../data/api_exception.dart';
import '../../core/markdown_text.dart';
import '../video/ai_short_video.dart';
import 'image_recognize_screen.dart';
import 'native_tone_panel.dart';
import 'cover_quote_panel.dart';
import '../hot/hot_topics_screen.dart';

/// 服务端返回了空内容包时给用户看的说明。
const kEmptyPackMessage = '这次没有生成出内容（服务端返回为空），未保存，也不算一次成功生成。请重新生成。';

class CreateScreen extends ConsumerStatefulWidget {
  final String? presetTopic;
  const CreateScreen({super.key, this.presetTopic});

  @override
  ConsumerState<CreateScreen> createState() => _CreateScreenState();
}

class _CreateScreenState extends ConsumerState<CreateScreen> {
  final _topicController = TextEditingController();
  bool _isGenerating = false;
  ContentPack? _generatedPack;
  final Set<String> _platforms = {...kDefaultPlatforms};
  bool _saving = false;
  bool _saved = false;
  String? _savedContentId;
  String? _generateError;
  // 今天的 AI 额度已用完（AI_PRODUCT_DAILY_LIMIT）：停用生成按钮，直到离开本页再进来。
  bool _dailyLimit = false;
  List<ComplianceHit> _generateHits = const [];
  int _elapsedSeconds = 0;
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    final preset = widget.presetTopic?.trim() ?? '';
    if (preset.isNotEmpty) _topicController.text = preset;
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _topicController.dispose();
    super.dispose();
  }

  /// 生成失败时的原因，常驻屏幕（不只是一闪而过的提示条）。

  /// [avoidTerms]：「按建议改写重试」时带上上一版被合规检查拦下的用语。
  Future<void> _generateContentPack({List<String>? avoidTerms}) async {
    if (_topicController.text.trim().isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('请输入主题')));
      return;
    }

    FocusManager.instance.primaryFocus?.unfocus();
    _ticker?.cancel();
    _elapsedSeconds = 0;
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() => _elapsedSeconds++);
    });
    setState(() {
      _isGenerating = true;
      _generateError = null;
      _generateHits = const [];
    });

    try {
      final api = ref.read(apiClientProvider);
      final pack = await api.generateContentPack(
        topic: _topicController.text.trim(),
        platforms: _platforms.toList(),
        avoidTerms: avoidTerms,
      );
      if (mounted) {
        setState(() {
          if (pack.isEmpty) {
            // 空结果不当成功：不显示「内容包已生成」，也不给保存入口。
            _generatedPack = null;
            _generateError = kEmptyPackMessage;
          } else {
            _generatedPack = pack;
            refreshWorkspace(ref);
          }
          _saved = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _generateError = _describeGenerateError(e);
          _generateHits = e is ApiException ? e.hits : const [];
          if (e is ApiException && e.dailyLimit) _dailyLimit = true;
        });
      }
    } finally {
      _ticker?.cancel();
      if (mounted) {
        setState(() {
          _isGenerating = false;
        });
      }
    }
  }

  String _describeGenerateError(Object e) {
    if (e is ApiException && e.dailyLimit) return kAiProductDailyLimitMessage;
    if (e is ApiException && e.timedOut) {
      return '生成耗时过长，已中止。你的网络可能较慢，请重试。';
    }
    return friendlyError(e, fallback: '生成失败，请稍后重试');
  }

  Future<void> _saveGeneratedPack() async {
    final pack = _generatedPack;
    if (pack == null || _saving || _saved) return;
    setState(() => _saving = true);
    try {
      final id = await ref.read(apiClientProvider).saveContentPack(pack);
      refreshWorkspace(ref);
      if (mounted) {
        setState(() {
          _saved = true;
          _savedContentId = id;
        });
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('已保存为云端草稿')));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(friendlyError(error, fallback: '保存失败，请稍后重试'))));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showPlatformAdapters(ContentPack pack) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => PlatformAdapterSheet(
        payloads: pack.platformPayloads ?? const <String, PlatformPayload>{},
      ),
    );
  }

  void _applyTopicPrefill(String topic) {
    final text = topic.trim();
    if (text.isEmpty || _topicController.text == text) return;
    _topicController.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }

  @override
  Widget build(BuildContext context) {
    // 首页选题任务卡点击后，把该选题预填到创作输入框（本页在 IndexedStack 中常驻，initState 不会重跑）。
    ref.listen<int>(contentPackTopicSerialProvider, (previous, next) {
      if (previous == next) return;
      _applyTopicPrefill(ref.read(contentPackTopicProvider));
    });
    return Scaffold(
            body: SafeArea(
        child: CustomScrollView(
          slivers: [
            // Header
            SliverToBoxAdapter(child: _buildHeader(context)),

            // Input Section
            SliverToBoxAdapter(child: _buildInputSection(context)),

            // Generated Content
            if (_generatedPack != null) ...[
              SliverToBoxAdapter(child: _buildGeneratedContent(context)),
            ],

            const SliverToBoxAdapter(child: SizedBox(height: 100)),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
      child: Row(
        children: [
          const Expanded(child: Text('创作', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600))),
          _CoverModeSwitch(onCover: () {}),
        ],
      ),
    );
  }

  Widget _buildInputSection(BuildContext context) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          TextField(
            controller: _topicController,
            maxLines: 3,
            decoration: InputDecoration(
              hintText: '写一句主题',
              hintStyle: const TextStyle(color: AppTheme.textWeak),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: const BorderSide(color: AppTheme.cardBorder),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: const BorderSide(color: AppTheme.brand, width: 2),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              VoiceMicButton(controller: _topicController, copy: voiceCopyZh, controlKey: 'voice-mic-topic'),
              IconButton(
                key: const ValueKey('create-recognize'),
                tooltip: '拍照识图',
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ImageRecognizeScreen())),
                icon: const Icon(Icons.document_scanner_outlined),
              ),
              IconButton(
                key: const ValueKey('open-hot-topics'),
                tooltip: '热点灵感',
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const HotTopicsScreen())),
                icon: const Icon(Icons.local_fire_department_outlined),
              ),
              const Spacer(),
              const Text('语音 · 识图 · 热点', style: TextStyle(fontSize: 11, color: AppTheme.textWeak)),
            ],
          ),
          const SizedBox(height: 8),
          CoverQuotePanel(topic: _topicController.text, script: _generatedPack?.script ?? ''),
          const SizedBox(height: 12),
          PlatformPicker(
            selected: _platforms,
            onChanged: (v) => setState(() {
              _platforms
                ..clear()
                ..addAll(v);
            }),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              const Expanded(child: Text('深度精修', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600))),
              const Text('草稿，待主人定', style: TextStyle(fontSize: 11, color: AppTheme.vipGold)),
              Switch(value: false, onChanged: (_) {}),
            ],
          ),
          SizedBox(
            width: double.infinity,
            height: 48,
            child: ElevatedButton(
              onPressed: (_isGenerating || _dailyLimit) ? null : _generateContentPack,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.brand,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              child: _isGenerating
                  ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                  : const Text('一键生成多端内容', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            ),
          ),
          if (_isGenerating || _generateError != null) ...[
            const SizedBox(height: 16),
            GenerateStatusCard(
              generating: _isGenerating,
              elapsedSeconds: _elapsedSeconds,
              error: _generateError,
              hits: _generateHits,
              dailyLimit: _dailyLimit,
              onRetry: _generateContentPack,
              onRewrite: (terms) => _generateContentPack(avoidTerms: terms),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildGeneratedContent(BuildContext context) {
    final pack = _generatedPack!;

    final primary = Theme.of(context).colorScheme.primary;
    Widget chip(IconData i, String t) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          decoration: BoxDecoration(color: primary.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(999)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(i, size: 16, color: primary),
            const SizedBox(width: 6),
            Text(t, style: TextStyle(fontSize: 14, color: primary, fontWeight: FontWeight.w600)),
          ]),
        );

    return Container(
      margin: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Image.asset('assets/images/cf_ai_result.webp', width: 72, height: 72, fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => const SizedBox(width: 72, height: 72)),
            ),
            const SizedBox(width: 14),
            const Expanded(
              child: Text('内容包已生成', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, height: 1.3)),
            ),
          ]),
          const SizedBox(height: 12),
          if ((pack.coverImageUrl ?? '').isNotEmpty || pack.images.isNotEmpty) ...[
            PlatformCover(
              url: (pack.coverImageUrl ?? '').isNotEmpty ? pack.coverImageUrl : pack.images.first.url,
              aspectRatio: pack.images.isNotEmpty ? pack.images.first.aspectRatio : '3:4',
              label: pack.images.isNotEmpty ? pack.images.first.aiGeneratedLabel : '本配图由 AI 生成',
            ),
            if (pack.images.isNotEmpty && pack.images.first.fallbackNotice.trim().isNotEmpty) ...[
              const SizedBox(height: 6),
              Row(
                key: const ValueKey('cover-source-notice'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    pack.images.first.source == 'local' ? Icons.dashboard_customize_outlined : Icons.auto_awesome_outlined,
                    size: 16,
                    color: AppTheme.textSecondary,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      pack.images.first.fallbackNotice.trim(),
                      style: const TextStyle(fontSize: 12.5, height: 1.5, color: AppTheme.textSecondary),
                    ),
                  ),
                ],
              ),
            ],
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => copyPlatformImage(
                  context,
                  ((pack.coverImageUrl ?? '').isNotEmpty ? pack.coverImageUrl : pack.images.first.url) ?? '',
                ),
                icon: const Icon(Icons.save_alt, size: 18),
                label: const Text('复制配图'),
              ),
            ),
            const SizedBox(height: 12),
          ],
          if (pack.complianceBanner.isNotEmpty)
            Container(
              key: const ValueKey('compliance-banner'),
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFECFDF3),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(pack.complianceBanner, style: const TextStyle(fontSize: 13, height: 1.4)),
            ),
          if (pack.sourcesNote != null && pack.sourcesNote!.trim().isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(pack.sourcesNote!, style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
            ),
          Wrap(spacing: 8, runSpacing: 8, children: [
            chip(Icons.title, '${pack.titles.length} 个标题'),
            chip(Icons.bolt, '${pack.hooks.length} 个钩子'),
            chip(Icons.tag, '${pack.hashtags.length} 个标签'),
          ]),
          const SizedBox(height: 16),
          // Titles
          _buildContentCard(
            context,
            '生成的标题',
            Column(
              children: pack.titles.asMap().entries.map((entry) {
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: Theme.of(
                            context,
                          ).primaryColor.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Center(
                          child: Text(
                            '${entry.key + 1}',
                            style: TextStyle(
                              color: Theme.of(context).primaryColor,
                              fontWeight: FontWeight.bold,
                              fontSize: 14,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(child: MarkdownText(entry.value, style: const TextStyle(fontSize: 15, height: 1.55))),
                    ],
                  ),
                );
              }).toList(),
            ),
            speak: plainFromMarkdown(pack.titles.join('\n')),
          ),

          const SizedBox(height: 16),

          // Hooks
          _buildContentCard(
            context,
            '钩子',
            Column(
              children: pack.hooks.map((hook) {
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    children: [
                      const Icon(Icons.bolt, color: Colors.orange, size: 18),
                      const SizedBox(width: 8),
                      Expanded(child: MarkdownText(hook, style: const TextStyle(fontSize: 15, height: 1.55))),
                    ],
                  ),
                );
              }).toList(),
            ),
            speak: plainFromMarkdown(pack.hooks.join('\n')),
          ),

          const SizedBox(height: 16),

          // Script
          _buildContentCard(
            context,
            '脚本',
            Container(
              padding: const EdgeInsets.fromLTRB(14, 4, 4, 4),
              decoration: BoxDecoration(
                border: Border(left: BorderSide(color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.5), width: 3)),
              ),
              child: StructuredMarkdown(pack.script, style: const TextStyle(fontSize: 15, height: 1.75)),
            ),
            speak: plainFromMarkdown(pack.script),
          ),

          const SizedBox(height: 16),
          NativeTonePanel(
            text: pack.script,
            topic: pack.topic.isNotEmpty ? pack.topic : _topicController.text,
            title: pack.titles.isNotEmpty ? pack.titles.first : '',
            platforms: _platforms.toList(),
          ),
          const SizedBox(height: 16),

          // Hashtags
          _buildContentCard(
            context,
            '标签',
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: pack.hashtags.map((tag) {
                return Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: Theme.of(
                      context,
                    ).primaryColor.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(
                    tag,
                    style: TextStyle(color: Theme.of(context).primaryColor),
                  ),
                );
              }).toList(),
            ),
          ),

          const SizedBox(height: 16),
          AiShortVideoSection(
            contentId: _savedContentId,
            promptHint: pack.titles.isNotEmpty ? pack.titles.first : _topicController.text,
          ),
          const SizedBox(height: 24),

          // Action Buttons
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: (_saving || _saved) ? null : _saveGeneratedPack,
                  icon: Icon(_saved ? Icons.check : Icons.save),
                  label: Text(_saved ? '已保存' : '保存到内容包'),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    side: BorderSide(color: Theme.of(context).primaryColor),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton.icon(
                  onPressed: () => _showPlatformAdapters(pack),
                  icon: const Icon(Icons.adjust),
                  label: const Text('平台适配'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Theme.of(context).primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            key: const ValueKey('open-manual-schedule'),
            onPressed: _saving
                ? null
                : () => showManualScheduleSheet(
                      context: context,
                      ensureContentId: () async {
                        final existing = _savedContentId;
                        if (existing != null && existing.isNotEmpty) return existing;
                        final current = _generatedPack;
                        if (current == null) throw ApiException('请先生成内容');
                        final id = await ref.read(apiClientProvider).saveContentPack(current);
                        refreshWorkspace(ref);
                        if (mounted) {
                          setState(() {
                            _saved = true;
                            _savedContentId = id;
                          });
                        }
                        return id;
                      },
                    ),
            icon: const Icon(Icons.event_available_outlined),
            label: const Text('加入发布排期（人工确认）'),
          ),
        ],
      ),
    );
  }

  IconData _iconForTitle(String t) {
    switch (t) {
      case '生成的标题': return Icons.title;
      case '钩子': return Icons.bolt;
      case '脚本': return Icons.description_outlined;
      case '标签': return Icons.tag;
      default: return Icons.auto_awesome;
    }
  }

  Widget _buildContentCard(BuildContext context, String title, Widget content, {String? speak}) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(
              width: 30,
              height: 30,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(9),
              ),
              child: Icon(_iconForTitle(title), size: 18, color: Theme.of(context).colorScheme.primary),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
            if (speak != null) SpeakButton(text: speak, copy: voiceCopyZh, controlKey: 'voice-speak-$title'),
          ]),
          const SizedBox(height: 12),
          content,
        ],
      ),
    );
  }
}

class _CoverModeSwitch extends StatefulWidget {
  const _CoverModeSwitch({required this.onCover});
  final VoidCallback onCover;

  @override
  State<_CoverModeSwitch> createState() => _CoverModeSwitchState();
}

class _CoverModeSwitchState extends State<_CoverModeSwitch> {
  bool _cover = false;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: const Color(0xFFEEF0F8), borderRadius: BorderRadius.circular(999)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _pill('正文', !_cover, () => setState(() => _cover = false)),
          _pill('封面轮播', _cover, () {
            setState(() => _cover = true);
            widget.onCover();
          }),
        ],
      ),
    );
  }

  Widget _pill(String label, bool on, VoidCallback tap) {
    return GestureDetector(
      onTap: tap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(color: on ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(999)),
        child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: on ? AppTheme.brand : AppTheme.textSecondary)),
      ),
    );
  }
}
