import '../data/models.dart';

/// 素材库展示名：有中文标题就用标题；只有英文文件名或扩展名时改成中文类型名。
String friendlyAssetName(Asset asset) {
  final name = (asset.name ?? '').trim();
  final fallback = switch (asset.type) {
    AssetType.image => '图片素材',
    AssetType.video => '视频素材',
    AssetType.script => '脚本素材',
  };
  if (name.isEmpty) return fallback;
  if (RegExp(r'[\u3400-\u9fff]').hasMatch(name)) return name;
  if (RegExp(r'\.(png|jpe?g|webp|gif|bmp|mp4|mov|webm)$', caseSensitive: false).hasMatch(name)) {
    return fallback;
  }
  if (RegExp(r'^[A-Za-z0-9._-]+$').hasMatch(name)) return fallback;
  return name;
}
