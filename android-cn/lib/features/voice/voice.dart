import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../account/plan_usage_screen.dart';

/// Copy for the mic and speaker. Chinese on the domestic apps, English on the international apps.
class VoiceCopy {
  final String mic;
  final String listening;
  final String speak;
  final String stop;
  final String micDenied;
  final String unavailable;
  final String noChineseVoice;
  final String speakFailed;
  final String ttsNotIncluded;
  final String locale;

  const VoiceCopy({
    required this.mic,
    required this.listening,
    required this.speak,
    required this.stop,
    required this.micDenied,
    required this.unavailable,
    required this.noChineseVoice,
    required this.speakFailed,
    this.ttsNotIncluded = '当前版本暂不支持语音朗读，升级 VIP 即可使用',
    required this.locale,
  });
}

const voiceCopyZh = VoiceCopy(
  mic: '语音输入',
  listening: '正在听，再点停止',
  speak: '朗读',
  stop: '停止朗读',
  micDenied: '需要麦克风和语音识别权限，请在系统设置里允许后重试',
  unavailable: '这台设备暂时不能使用语音',
  noChineseVoice: '这台设备没有可用的中文语音，暂时不能朗读。',
  speakFailed: '朗读没有完成。请稍后再试，本次没有改用其他语音服务。',
  locale: 'zh-CN',
);

class VoiceException implements Exception {
  final String code;
  VoiceException(this.code);
}

/// Appends a recognized phrase without eating the words already in the field.
String joinVoiceText(String base, String spoken) {
  final extra = spoken.trim();
  if (extra.isEmpty) return base;
  if (base.trim().isEmpty) return extra;
  return '${base.trimRight()} $extra';
}

abstract class VoiceTransport {
  Future<void> listenStart(String locale);
  Future<void> listenStop();
  Future<void> speak(String text, String locale);
  Future<void> speakStop();
  Stream<Map<String, dynamic>> get events;
}

class ChannelVoiceTransport implements VoiceTransport {
  static const _method = MethodChannel('contentflow/voice');
  static const _events = EventChannel('contentflow/voice/events');
  Stream<Map<String, dynamic>>? _cached;

  @override
  Stream<Map<String, dynamic>> get events => _cached ??= _events.receiveBroadcastStream().map((event) {
        final raw = event is Map ? event : const <Object?, Object?>{};
        return Map<String, dynamic>.from(raw);
      });

  @override
  Future<void> listenStart(String locale) => _method.invokeMethod('listenStart', {'locale': locale});

  @override
  Future<void> listenStop() => _method.invokeMethod('listenStop');

  @override
  Future<void> speak(String text, String locale) => _method.invokeMethod('speak', {'text': text, 'locale': locale});

  @override
  Future<void> speakStop() => _method.invokeMethod('speakStop');
}

/// One session for the screen. The platform channel is not touched until a control is tapped.
class VoiceController extends ChangeNotifier {
  VoiceController({VoiceTransport? transport}) : _transport = transport;

  final VoiceTransport? _transport;
  VoiceTransport? _opened;
  VoiceTransport get transport => _opened ??= _transport ?? ChannelVoiceTransport();

  bool listening = false;
  String? listeningKey;
  bool speaking = false;
  String? speakingKey;
  String? lastError;
  int feedbackSerial = 0;
  String? feedbackKey;
  String? feedbackCode;
  StreamSubscription<Map<String, dynamic>>? _sub;
  void Function(String text, bool isFinal)? _onText;

  Future<void> _ensure() async {
    _sub ??= transport.events.listen(_onEvent, onError: (_) {
      _fail(speakingKey, 'speak-failed');
    });
  }

  void _fail(String? key, String code) {
    listening = false;
    listeningKey = null;
    speaking = false;
    speakingKey = null;
    lastError = code;
    feedbackKey = key;
    feedbackCode = code;
    feedbackSerial++;
    notifyListeners();
  }

  void _onEvent(Map<String, dynamic> event) {
    final type = event['type']?.toString() ?? '';
    final text = event['text']?.toString() ?? '';
    switch (type) {
      case 'partial':
        _onText?.call(text, false);
      case 'final':
        _onText?.call(text, true);
        listening = false;
        listeningKey = null;
        notifyListeners();
      case 'listen-end':
        listening = false;
        listeningKey = null;
        notifyListeners();
      case 'speak-start':
        speaking = true;
        notifyListeners();
      case 'speak-done':
        speaking = false;
        speakingKey = null;
        notifyListeners();
      case 'error':
        _fail(speakingKey, text.isEmpty ? 'speak-failed' : text);
    }
  }

  Future<void> toggleListen({
    String? key,
    required String locale,
    required void Function(String text, bool isFinal) onText,
  }) async {
    await _ensure();
    lastError = null;
    if (listening && (key == null || listeningKey == key)) {
      listening = false;
      listeningKey = null;
      notifyListeners();
      await transport.listenStop();
      return;
    }
    if (listening) {
      listening = false;
      listeningKey = null;
      await transport.listenStop();
    }
    if (speaking) {
      speaking = false;
      speakingKey = null;
      await transport.speakStop();
    }
    _onText = onText;
    listeningKey = key;
    listening = true;
    notifyListeners();
    try {
      await transport.listenStart(locale);
    } on PlatformException catch (error) {
      listening = false;
      listeningKey = null;
      lastError = error.code;
      notifyListeners();
      throw VoiceException(error.code);
    }
  }

  Future<void> toggleSpeak({required String key, required String text, required String locale}) async {
    final trimmed = text.trim();
    if (trimmed.isEmpty) return;
    await _ensure();
    lastError = null;
    if (speaking && speakingKey == key) {
      speaking = false;
      speakingKey = null;
      notifyListeners();
      await transport.speakStop();
      return;
    }
    if (listening) {
      listening = false;
      listeningKey = null;
      await transport.listenStop();
    }
    speakingKey = key;
    speaking = true;
    notifyListeners();
    try {
      await transport.speak(trimmed, locale);
    } on PlatformException catch (error) {
      _fail(key, error.code.isEmpty ? 'speak-failed' : error.code);
    } catch (_) {
      _fail(key, 'speak-failed');
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }
}

/// Shared device session. Tests pass their own [VoiceController] into the buttons.
final VoiceController deviceVoice = VoiceController();

String voiceMessageFor(String code, VoiceCopy copy) {
  switch (code) {
    case 'permission':
      return copy.micDenied;
    case 'no-chinese-voice':
    case 'lang-missing':
    case 'lang-not-supported':
      return copy.noChineseVoice;
    case 'tts-not-included':
    case 'tts-quota':
    case '400':
      return copy.ttsNotIncluded;
    case 'tts':
    case 'speak-failed':
    case 'speak-error':
      return copy.speakFailed;
    default:
      return copy.unavailable;
  }
}

String _messageFor(VoiceException error, VoiceCopy copy) => voiceMessageFor(error.code, copy);

/// Round mic at the trailing edge of a compose field. 56px so a thumb can hit it.
class VoiceMicButton extends StatefulWidget {
  final TextEditingController controller;
  final VoiceCopy copy;
  final VoiceController? voice;
  final String controlKey;

  const VoiceMicButton({
    super.key,
    required this.controller,
    required this.copy,
    this.voice,
    this.controlKey = 'voice-mic',
  });

  @override
  State<VoiceMicButton> createState() => _VoiceMicButtonState();
}

class _VoiceMicButtonState extends State<VoiceMicButton> {
  VoiceController get _voice => widget.voice ?? deviceVoice;
  String? _base;

  @override
  void initState() {
    super.initState();
    _voice.addListener(_rebuild);
  }

  @override
  void didUpdateWidget(VoiceMicButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.voice != widget.voice) {
      (oldWidget.voice ?? deviceVoice).removeListener(_rebuild);
      _voice.addListener(_rebuild);
    }
  }

  @override
  void dispose() {
    _voice.removeListener(_rebuild);
    super.dispose();
  }

  void _rebuild() {
    if (mounted) setState(() {});
  }

  void _apply(String text, bool isFinal) {
    _base ??= widget.controller.text;
    final next = joinVoiceText(_base!, text);
    widget.controller.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: next.length),
    );
    if (isFinal) _base = next;
  }

  bool get _isThisListening =>
      _voice.listening && (_voice.listeningKey == null || _voice.listeningKey == widget.controlKey);

  Future<void> _toggle() async {
    if (!_isThisListening) _base = widget.controller.text;
    try {
      await _voice.toggleListen(
        key: widget.controlKey,
        locale: widget.copy.locale,
        onText: _apply,
      );
      if (!_isThisListening) _base = widget.controller.text;
    } on VoiceException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_messageFor(error, widget.copy))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final on = _isThisListening;
    final label = on ? widget.copy.listening : widget.copy.mic;
    final scheme = Theme.of(context).colorScheme;
    return Tooltip(
      message: label,
      child: Semantics(
        button: true,
        label: label,
        child: Material(
          key: ValueKey(widget.controlKey),
          color: on ? scheme.primary : scheme.primaryContainer,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: _toggle,
            child: SizedBox(
              width: 56,
              height: 56,
              child: Icon(
                on ? Icons.stop_rounded : Icons.mic_none_rounded,
                size: 26,
                color: on ? scheme.onPrimary : scheme.onPrimaryContainer,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Speaker for one AI text block. The icon is small; the hit target is 48px for a thumb.
class SpeakButton extends StatefulWidget {
  final String text;
  final VoiceCopy copy;
  final VoiceController? voice;
  final String controlKey;

  const SpeakButton({
    super.key,
    required this.text,
    required this.copy,
    this.voice,
    required this.controlKey,
  });

  @override
  State<SpeakButton> createState() => _SpeakButtonState();
}

class _SpeakButtonState extends State<SpeakButton> {
  VoiceController get _voice => widget.voice ?? deviceVoice;
  int _seenFeedback = 0;

  @override
  void initState() {
    super.initState();
    _voice.addListener(_rebuild);
  }

  @override
  void didUpdateWidget(SpeakButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.voice != widget.voice) {
      (oldWidget.voice ?? deviceVoice).removeListener(_rebuild);
      _voice.addListener(_rebuild);
    }
  }

  @override
  void dispose() {
    _voice.removeListener(_rebuild);
    super.dispose();
  }

  void _rebuild() {
    if (!mounted) return;
    final serial = _voice.feedbackSerial;
    String? message;
    if (serial != _seenFeedback) {
      _seenFeedback = serial;
      if (_voice.feedbackKey == widget.controlKey) {
        message = voiceMessageFor(_voice.feedbackCode ?? '', widget.copy);
      }
    }
    setState(() {});
    if (message != null && message.isNotEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
    }
  }

  bool get _playing => _voice.speaking && _voice.speakingKey == widget.controlKey;

  Future<bool> _isFreePlanWithoutTts() async {
    try {
      final container = ProviderScope.containerOf(context, listen: false);
      final existing = container.read(subscriptionStatusProvider).valueOrNull;
      final status = existing ??
          await container
              .read(subscriptionStatusProvider.future)
              .timeout(const Duration(seconds: 2));
      final ttsCap = status.limits['max_tts_chars_monthly'];
      if (ttsCap != null && ttsCap <= 0) return true;
      return status.plan.toLowerCase() == 'free';
    } catch (_) {
      return false;
    }
  }

  void _showTtsUpgradeNotice(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          // 带操作按钮的 SnackBar 默认会一直停留；这里限定 3 秒后自动收起。
          duration: const Duration(seconds: 3),
          persist: false,
          action: SnackBarAction(
            label: '查看套餐',
            onPressed: () {
              if (!mounted) return;
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const PlanUsageScreen()),
              );
            },
          ),
        ),
      );
  }

  Future<void> _toggle() async {
    if (!_playing && await _isFreePlanWithoutTts()) {
      _showTtsUpgradeNotice(widget.copy.ttsNotIncluded);
      return;
    }
    try {
      await _voice.toggleSpeak(key: widget.controlKey, text: widget.text, locale: widget.copy.locale);
    } on VoiceException catch (error) {
      if (!mounted) return;
      final msg = _messageFor(error, widget.copy);
      if (error.code == 'tts-not-included' || error.code == 'tts-quota' || error.code == '400') {
        _showTtsUpgradeNotice(msg);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.text.trim().isEmpty) return const SizedBox.shrink();
    final label = _playing ? widget.copy.stop : widget.copy.speak;
    return IconButton(
      key: ValueKey(widget.controlKey),
      tooltip: label,
      onPressed: _toggle,
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      iconSize: 22,
      icon: Icon(_playing ? Icons.stop_rounded : Icons.volume_up_rounded),
    );
  }
}
