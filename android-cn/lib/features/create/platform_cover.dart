import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../../core/authenticated_media.dart';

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

final _embeddedRaster = RegExp(
  r'''<image\b[^>]*(?:href|xlink:href)\s*=\s*["'](data:image\/(?:jpeg|jpg|png|webp|gif);base64,[^"']+)["']''',
  caseSensitive: false,
);

/// 从带内嵌位图的 SVG 里取出 JPEG/PNG 字节。flutter_svg 画不出这种内嵌图。
Uint8List? embeddedRasterBytes(String svg) {
  final match = _embeddedRaster.firstMatch(svg);
  if (match == null) return null;
  final dataUrl = match.group(1) ?? '';
  final comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  try {
    return base64Decode(dataUrl.substring(comma + 1));
  } catch (_) {
    return null;
  }
}

String decodeSvgPayload(String url) {
  final comma = url.indexOf(',');
  final payload = comma >= 0 ? url.substring(comma + 1) : '';
  if (url.contains(';base64,')) {
    return utf8.decode(base64Decode(payload));
  }
  return Uri.decodeComponent(payload);
}

Widget buildCoverImage(BuildContext context, String url, {BoxFit fit = BoxFit.cover}) {
  if (url.startsWith('data:image/svg+xml')) {
    try {
      final svg = decodeSvgPayload(url);
      final raster = embeddedRasterBytes(svg);
      if (raster != null && raster.isNotEmpty) {
        return Image.memory(
          raster,
          fit: fit,
          gaplessPlayback: true,
          errorBuilder: (_, __, ___) => const Center(child: Text('配图暂时无法显示', style: TextStyle(fontSize: 12))),
        );
      }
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
  return AppNetworkImage(
    url: url,
    fit: fit,
    errorBuilder: (_) => const Center(child: Text('配图暂时无法显示', style: TextStyle(fontSize: 12))),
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
