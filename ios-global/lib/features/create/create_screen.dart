import 'dart:async';
import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import '../../core/illustrated_gl.dart';
import '../../data/api_exception.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import 'platform_options.dart';
import 'generate_status.dart';
import 'market_options.dart';
import '../voice/voice.dart';
import '../../core/markdown_text.dart';

/// Shown when the server answered with an empty content pack.
const kEmptyPackMessage =
    'Nothing was generated this time (the server returned an empty result). It was not saved and does not count as a successful generation. Please try again.';

class CreateScreen extends ConsumerStatefulWidget {
  const CreateScreen({super.key});

  @override
  ConsumerState<CreateScreen> createState() => _CreateScreenState();
}

class _CreateScreenState extends ConsumerState<CreateScreen> {
  final _topicController = TextEditingController();
  final _materialController = TextEditingController();
  String _targetMarket = '';
  bool _isGenerating = false;
  ContentPack? _generatedPack;
  final Set<String> _platforms = {...kDefaultPlatforms};
  bool _saving = false;
  bool _saved = false;
  String? _generateError;
  // Today's AI quota is used up (AI_PRODUCT_DAILY_LIMIT): generation stays off until the user leaves and reopens this screen.
  bool _dailyLimit = false;
  int _elapsedSeconds = 0;
  Timer? _ticker;

  @override
  void dispose() {
    _ticker?.cancel();
    _topicController.dispose();
    _materialController.dispose();
    super.dispose();
  }

  /// Why the last generation failed. Stays on screen (a snackbar alone disappears).

  Future<void> _generateContentPack() async {
    if (_topicController.text.trim().isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Please enter a topic')));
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
    });

    try {
      final api = ref.read(apiClientProvider);
      final pack = await api.generateContentPack(
        topic: _topicController.text.trim(),
        targetMarket: _targetMarket,
        material: _materialController.text,
        platforms: _platforms.toList(),
      );
      if (mounted) {
        setState(() {
          if (pack.isEmpty) {
            // An empty result is not a success: no "Content pack ready", no save button.
            _generatedPack = null;
            _generateError = kEmptyPackMessage;
          } else {
            _generatedPack = pack;
          }
          _saved = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _generateError = _describeGenerateError(e);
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
      return 'Generation took too long and was stopped. Your connection may be slow, so please try again.';
    }
    if (e is ApiException) return e.message;
    return 'Generation failed. Please try again.';
  }

  Future<void> _saveGeneratedPack() async {
    final pack = _generatedPack;
    if (pack == null || _saving || _saved) return;
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).saveContentPack(pack);
      ref.invalidate(contentDraftsProvider);
      if (mounted) {
        setState(() => _saved = true);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Saved as a cloud draft')));
      }
    } catch (error) {
      if (mounted) {
        final message = error is ApiException
            ? error.message
            : 'Could not save. Please try again later.';
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(message)));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showPlatformAdapters(ContentPack pack) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => PlatformAdapterSheet(
        payloads: pack.platformPayloads ?? const <String, PlatformPayload>{},
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.page(context),
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            // Header
            SliverToBoxAdapter(child: _buildHeader(context)),
            const SliverToBoxAdapter(child: Padding(
              padding: EdgeInsets.fromLTRB(20, 8, 20, 0),
              child: Text('The AI label stays on the draft. This is not legal advice. An author cannot approve their own draft.', key: ValueKey('compliance-notice')),
            )),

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
    return const GlHeroBanner(
      asset: 'assets/images/cfg_create_hero.webp',
      title: 'Quick create',
      subtitle: 'Turn one topic into titles, hooks, a script and hashtags.',
    );
  }

  Widget _buildInputSection(BuildContext context) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Enter topic',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: TextField(
                  controller: _topicController,
                  maxLines: 3,
                  decoration: InputDecoration(
                    hintText: 'e.g. Python basics tutorial',
                    hintStyle: const TextStyle(color: Colors.grey),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide(color: Colors.grey.shade300),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide(
                        color: Theme.of(context).primaryColor,
                        width: 2,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              VoiceMicButton(controller: _topicController, copy: voiceCopyEn, controlKey: 'voice-mic-topic'),
            ],
          ),
          const SizedBox(height: 16),
          TargetMarketField(
            value: _targetMarket,
            onChanged: (v) => setState(() => _targetMarket = v),
          ),
          const SizedBox(height: 16),
          MaterialField(controller: _materialController),
          const SizedBox(height: 16),
          PlatformPicker(
            selected: _platforms,
            onChanged: (v) => setState(() {
              _platforms
                ..clear()
                ..addAll(v);
            }),
          ),
          const SizedBox(height: 20),
          SizedBox(
            width: double.infinity,
            height: 50,
            child: ElevatedButton(
              onPressed: (_isGenerating || _dailyLimit) ? null : _generateContentPack,
              style: ElevatedButton.styleFrom(
                backgroundColor: Theme.of(context).primaryColor,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              child: _isGenerating
                  ? const SizedBox(
                      width: 24,
                      height: 24,
                      child: CircularProgressIndicator(
                        color: Colors.white,
                        strokeWidth: 2,
                      ),
                    )
                  : const Text(
                      'Generate content pack',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
            ),
          ),
          if (_isGenerating || _generateError != null) ...[
            const SizedBox(height: 16),
            GenerateStatusCard(
              generating: _isGenerating,
              elapsedSeconds: _elapsedSeconds,
              error: _generateError,
              dailyLimit: _dailyLimit,
              onRetry: _generateContentPack,
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildGeneratedContent(BuildContext context) {
    final pack = _generatedPack!;

    return Container(
      margin: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Image.asset('assets/images/cfg_result.webp', width: 72, height: 72, errorBuilder: (_, __, ___) => const SizedBox(width: 72, height: 72)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Content pack ready', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  _chip(context, '${pack.titles.length} titles'),
                  if (pack.hooks.isNotEmpty) _chip(context, '${pack.hooks.length} hooks'),
                  if (pack.hashtags.isNotEmpty) _chip(context, '${pack.hashtags.length} hashtags'),
                ]),
              ]),
            ),
          ]),
          const SizedBox(height: 16),
          // Titles
          _buildContentCard(
            context,
            'Generated titles',
            Column(
              children: pack.titles.asMap().entries.map((entry) {
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 24,
                        height: 24,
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
                              fontSize: 12,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(child: MarkdownText(entry.value)),
                    ],
                  ),
                );
              }).toList(),
            ),
            speak: plainFromMarkdown(pack.titles.join('\n')),
          ),

          if (pack.hooks.isNotEmpty) ...[
            const SizedBox(height: 16),

            // Hooks
            _buildContentCard(
              context,
              'Hooks',
              Column(
                children: pack.hooks.map((hook) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        const Icon(Icons.bolt, color: Colors.orange, size: 18),
                        const SizedBox(width: 8),
                        Expanded(child: MarkdownText(hook)),
                      ],
                    ),
                  );
                }).toList(),
              ),
              speak: plainFromMarkdown(pack.hooks.join('\n')),
            ),
          ],

          const SizedBox(height: 16),

          // Script
          _buildContentCard(
            context,
            'Script',
            Container(
              padding: const EdgeInsets.fromLTRB(14, 4, 4, 4),
              decoration: BoxDecoration(
                border: Border(left: BorderSide(color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.5), width: 3)),
              ),
              child: MarkdownText(pack.script, style: const TextStyle(fontSize: 15, height: 1.7)),
            ),
            speak: plainFromMarkdown(pack.script),
          ),

          if (pack.hashtags.isNotEmpty) ...[
            const SizedBox(height: 16),

            // Hashtags
            _buildContentCard(
              context,
              'Hashtags',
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
          ],

          if (pack.serverNotes.isNotEmpty) ...[
            const SizedBox(height: 16),
            _buildContentCard(
              context,
              'Before you publish',
              GenerationNotes(notes: pack.serverNotes),
            ),
          ],

          const SizedBox(height: 24),

          // Action Buttons
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: (_saving || _saved) ? null : _saveGeneratedPack,
                  icon: Icon(_saved ? Icons.check : Icons.save),
                  label: Text(_saved ? 'Saved' : 'Save to content pack'),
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
                  label: const Text('Platform adaptation'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Theme.of(context).primaryColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _chip(BuildContext context, String text) {
    final c = Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: c.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(14)),
      child: Text(text, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: c)),
    );
  }

  IconData _cardIcon(String title) {
    switch (title) {
      case 'Generated titles': return Icons.title;
      case 'Hooks': return Icons.bolt;
      case 'Script': return Icons.movie_creation_outlined;
      case 'Hashtags': return Icons.tag;
      default: return Icons.info_outline;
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
            Icon(_cardIcon(title), size: 20, color: Theme.of(context).colorScheme.primary),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
            if (speak != null) SpeakButton(text: speak, copy: voiceCopyEn, controlKey: 'voice-speak-$title'),
          ]),
          const SizedBox(height: 12),
          content,
        ],
      ),
    );
  }
}
