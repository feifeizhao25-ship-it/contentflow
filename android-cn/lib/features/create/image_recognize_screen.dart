import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/error_text.dart';
import '../../core/info_tip.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import '../assets/local_image.dart';
import 'image_recognize_result_card.dart';

class ImageRecognizeScreen extends ConsumerStatefulWidget {
  const ImageRecognizeScreen({super.key});

  @override
  ConsumerState<ImageRecognizeScreen> createState() => _ImageRecognizeScreenState();
}

class _ImageRecognizeScreenState extends ConsumerState<ImageRecognizeScreen> {
  final _hint = TextEditingController();
  String _status = '可拍摄或从相册选择图片，识别画面并给出可写主题。';
  ImageRecognizeResult? _result;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  @override
  void dispose() {
    _hint.dispose();
    super.dispose();
  }

  Future<void> _loadStatus() async {
    try {
      final status = await ref.read(apiClientProvider).recognizeImageStatus();
      if (!mounted) return;
      final notice = '${status['notice'] ?? ''}'.trim();
      if (notice.isNotEmpty) setState(() => _status = notice);
    } catch (error) {
      if (!mounted) return;
      setState(() => _status = friendlyError(error, fallback: '暂时无法确认图片识别是否开通'));
    }
  }

  Future<void> _pick(ImageSource source) async {
    try {
      final image = await ImagePicker().pickImage(source: source, imageQuality: 85);
      if (image == null) return;
      final bytes = await image.readAsBytes();
      final check = checkLocalImage(name: image.name.isNotEmpty ? image.name : image.path, sizeBytes: bytes.length);
      if (!check.ok) {
        _show(check.message);
        return;
      }
      setState(() {
        _busy = true;
        _status = '正在识别图片';
        _result = null;
      });
      final mime = image.mimeType ?? _mimeFromName(image.name);
      final payload = await ref.read(apiClientProvider).recognizeImage(
            imageBase64: base64Encode(bytes),
            mimeType: mime,
            hint: _hint.text.trim(),
          );
      if (!mounted) return;
      final result = ImageRecognizeResult.fromJson(payload);
      setState(() {
        _busy = false;
        _result = result;
        _status = result.notice;
      });
      _show(_status);
    } catch (error) {
      if (!mounted) return;
      final message = friendlyError(error, fallback: '图片识别没有成功，请稍后重试');
      setState(() {
        _busy = false;
        _status = message;
      });
      _show(message);
    }
  }

  String _mimeFromName(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  void _show(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('拍照识别'),
        actions: const [
          InfoTip(
            title: '识别说明',
            body: '达到今日费用上限、内容审核未通过或审核暂不可用时，将自动拦截且不调用识别模型。',
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text('拍照或选图生成选题建议；超额或未过审时不会调用识别模型。', style: TextStyle(fontSize: 13.5, height: 1.5)),
          const SizedBox(height: 12),
          Text(_status, key: const ValueKey('recognize-status')),
          const SizedBox(height: 12),
          TextField(controller: _hint, decoration: const InputDecoration(labelText: '补充说明，可不填')),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            children: [
              FilledButton.icon(
                key: const ValueKey('recognize-camera'),
                onPressed: _busy ? null : () => _pick(ImageSource.camera),
                icon: const Icon(Icons.photo_camera_outlined),
                label: const Text('拍照识别'),
              ),
              OutlinedButton.icon(
                key: const ValueKey('recognize-gallery'),
                onPressed: _busy ? null : () => _pick(ImageSource.gallery),
                icon: const Icon(Icons.photo_library_outlined),
                label: const Text('从相册识别'),
              ),
            ],
          ),
          if (_busy) const Padding(padding: EdgeInsets.only(top: 16), child: LinearProgressIndicator()),
          if (_result != null && _result!.summary.isNotEmpty) ...[
            const SizedBox(height: 16),
            ImageRecognizeResultCard(result: _result!),
          ],
        ],
      ),
    );
  }
}
