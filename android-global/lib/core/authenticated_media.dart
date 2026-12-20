import 'package:flutter/material.dart';

import '../config/global_config.dart';
import '../data/token_storage.dart';

/// Turn a relative materials path into an absolute API URL.
String resolveMediaUrl(String url, {String? apiBaseUrl}) {
  final trimmed = url.trim();
  if (trimmed.isEmpty) return trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  String base;
  try {
    base = (apiBaseUrl ?? AppConfig.apiBaseUrl).replaceFirst(RegExp(r'/$'), '');
  } catch (_) {
    return trimmed;
  }
  final origin = base.replaceFirst(RegExp(r'/api/v1$'), '');
  if (trimmed.startsWith('/')) return '$origin$trimmed';
  return '$base/$trimmed';
}

bool materialUrlNeedsAuth(String url) => url.contains('/materials/file/');

Future<Map<String, String>> materialAuthHeaders(String url) async {
  if (!materialUrlNeedsAuth(url)) return const <String, String>{};
  try {
    final token = await TokenStorage().readToken();
    if (token == null || token.isEmpty) return const <String, String>{};
    return <String, String>{'Authorization': 'Bearer $token'};
  } catch (_) {
    return const <String, String>{};
  }
}

/// Materials image: resolve relative URLs and attach the signed-in header when required.
class AppNetworkImage extends StatefulWidget {
  final String url;
  final BoxFit fit;
  final double? height;
  final double? width;
  final Widget Function(BuildContext context)? errorBuilder;

  const AppNetworkImage({
    super.key,
    required this.url,
    this.fit = BoxFit.cover,
    this.height,
    this.width,
    this.errorBuilder,
  });

  @override
  State<AppNetworkImage> createState() => _AppNetworkImageState();
}

class _AppNetworkImageState extends State<AppNetworkImage> {
  late Future<_ResolvedMedia> _pending;

  @override
  void initState() {
    super.initState();
    _pending = _resolve();
  }

  @override
  void didUpdateWidget(covariant AppNetworkImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url) _pending = _resolve();
  }

  Future<_ResolvedMedia> _resolve() async {
    final resolved = resolveMediaUrl(widget.url);
    final headers = await materialAuthHeaders(resolved);
    return _ResolvedMedia(resolved, headers);
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<_ResolvedMedia>(
      future: _pending,
      builder: (context, snapshot) {
        final data = snapshot.data;
        if (data == null) {
          return SizedBox(
            height: widget.height,
            width: widget.width,
            child: const Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))),
          );
        }
        return Image.network(
          data.url,
          fit: widget.fit,
          height: widget.height,
          width: widget.width,
          headers: data.headers.isEmpty ? null : data.headers,
          errorBuilder: (_, __, ___) =>
              widget.errorBuilder?.call(context) ??
              const Center(child: Text('Image unavailable', style: TextStyle(fontSize: 12))),
        );
      },
    );
  }
}

class _ResolvedMedia {
  final String url;
  final Map<String, String> headers;
  const _ResolvedMedia(this.url, this.headers);
}
