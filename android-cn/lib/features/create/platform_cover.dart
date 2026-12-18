import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// 平台封面。支持本地 SVG、图片数据和服务端地址，并给出加载和失败状态。
class PlatformCover extends StatelessWidget {
  final String? url;
  final String aspectRatio;
  final String label;

  const PlatformCover({
    super.key,
    this.url,
    this.aspectRatio = '3:4',
    this.label = '本配图由 AI 生成',
  });

  double get _ratio {
    final parts = aspectRatio.split(':');
    if (parts.length == 2) {
      final width = double.tryParse(parts[0]);
      final height = double.tryParse(parts[1]);
      if (width != null && height != null && height > 0) return width / height;
    }
    return 3 / 4;
  }

  @override
  Widget build(BuildContext context) {
    final link = url?.trim() ?? '';
    if (link.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AspectRatio(
          aspectRatio: _ratio,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: ColoredBox(
              color: Theme.of(context).colorScheme.surfaceContainerHighest,
              child: buildCoverImage(context, link),
            ),
          ),
        ),
        const SizedBox(height: 6),
        Text(label, style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
      ],
    );
  }
}

Widget buildCoverImage(BuildContext context, String url, {BoxFit fit = BoxFit.cover}) {
  if (url.startsWith('data:image/svg+xml')) {
    final comma = url.indexOf(',');
    final payload = comma >= 0 ? url.substring(comma + 1) : '';
    try {
      final svg = Uri.decodeComponent(payload);
      return SvgPicture.string(svg, fit: fit);
    } catch (_) {
      return const Center(child: Text('配图暂时无法显示', style: TextStyle(fontSize: 12)));
    }
  }
  if (url.startsWith('data:image/')) {
    final comma = url.indexOf(',');
    try {
      final bytes = base64Decode(url.substring(comma + 1));
      return Image.memory(
        bytes,
        fit: fit,
        errorBuilder: (_, __, ___) => const Center(child: Text('配图暂时无法显示', style: TextStyle(fontSize: 12))),
      );
    } catch (_) {
      return const Center(child: Text('配图暂时无法显示', style: TextStyle(fontSize: 12)));
    }
  }
  return Image.network(
    url,
    fit: fit,
    loadingBuilder: (context, child, progress) {
      if (progress == null) return child;
      return const Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)));
    },
    errorBuilder: (_, __, ___) => const Center(child: Text('配图暂时无法显示', style: TextStyle(fontSize: 12))),
  );
}

Future<void> copyPlatformImage(BuildContext context, String url) async {
  final link = url.trim();
  if (link.isEmpty) return;
  await Clipboard.setData(ClipboardData(text: link));
  if (context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已复制配图')));
  }
}
