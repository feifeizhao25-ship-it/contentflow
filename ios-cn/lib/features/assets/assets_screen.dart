import '../../core/illustrated.dart';
import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'local_image.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import 'drafts_view.dart';
import '../../core/error_text.dart';
import 'package:contentflow_cn/core/friendly_error.dart';

class AssetsScreen extends ConsumerWidget {
  const AssetsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final assetsAsync = ref.watch(assetsProvider);
    final selectedType = ref.watch(selectedAssetTypeProvider);
    final showDrafts = ref.watch(showDraftsProvider);

    return Scaffold(
            body: SafeArea(
        child: Column(
          children: [
            // Header
            _buildHeader(context, ref),
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Text('内容资料标为待审核。审核人留空。未审核的新版不会替换旧版。', key: ValueKey('library-pending')),
            ),

            // Filter Tabs
            _buildFilterTabs(context, ref, selectedType),

            // Assets Grid
            Expanded(
              child: showDrafts ? const DraftsView() : assetsAsync.when(
                data: (assets) => _buildAssetsGrid(context, assets),
                loading: () => const CfLoading(),
                error: (e, _) => Center(child: Text(friendlyError(e))),
              ),
            ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _showUploadDialog(context),
        backgroundColor: Theme.of(context).primaryColor,
        child: const Icon(Icons.add, color: Colors.white),
      ),
    );
  }

  Widget _buildHeader(BuildContext context, WidgetRef ref) {
    return Container(
      padding: const EdgeInsets.all(20),
      child: Row(
        children: [
          Icon(Icons.folder_copy_outlined, size: 30, color: Theme.of(context).colorScheme.primary),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '素材库',
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).primaryColor,
                  ),
                ),
                const Text(
                  '管理你的素材资源',
                  style: TextStyle(fontSize: 14, color: Colors.grey),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: () => _showUploadDialog(context),
            icon: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Theme.of(context).primaryColor,
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(Icons.upload, color: Colors.white, size: 20),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFilterTabs(
    BuildContext context,
    WidgetRef ref,
    AssetType? selectedType,
  ) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            _buildFilterChip(context, ref, null, '全部', selectedType),
            const SizedBox(width: 8),
            FilterChip(
              key: const ValueKey('drafts-chip'),
              label: const Text('草稿'),
              selected: ref.watch(showDraftsProvider),
              onSelected: (_) {
                ref.read(showDraftsProvider.notifier).state = true;
                ref.invalidate(contentDraftsProvider);
              },
              selectedColor: Theme.of(context).primaryColor.withValues(alpha: 0.2),
              checkmarkColor: Theme.of(context).primaryColor,
            ),
            const SizedBox(width: 8),
            _buildFilterChip(context, ref, AssetType.image, '图片', selectedType),
            const SizedBox(width: 8),
            _buildFilterChip(context, ref, AssetType.video, '视频', selectedType),
            const SizedBox(width: 8),
            _buildFilterChip(
              context,
              ref,
              AssetType.script,
              '脚本',
              selectedType,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFilterChip(
    BuildContext context,
    WidgetRef ref,
    AssetType? type,
    String label,
    AssetType? selectedType,
  ) {
    final isSelected = selectedType == type && !ref.watch(showDraftsProvider);

    return FilterChip(
      label: Text(label),
      selected: isSelected,
      onSelected: (_) {
        ref.read(showDraftsProvider.notifier).state = false;
        ref.read(selectedAssetTypeProvider.notifier).state = type;
        ref.invalidate(assetsProvider);
      },
      selectedColor: Theme.of(context).primaryColor.withValues(alpha: 0.2),
      checkmarkColor: Theme.of(context).primaryColor,
    );
  }

  Widget _buildAssetsGrid(BuildContext context, List<Asset> assets) {
    if (assets.isEmpty) {
      return const Center(
        child: CfEmptyState(
          asset: 'assets/images/cf_empty_assets.webp',
          title: '暂无素材',
          message: assetEmptyMessage,
        ),
      );
    }

    return GridView.builder(
      padding: const EdgeInsets.all(20),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        crossAxisSpacing: 12,
        mainAxisSpacing: 12,
      ),
      itemCount: assets.length,
      itemBuilder: (context, index) => _buildAssetCard(context, assets[index]),
    );
  }

  Widget _buildAssetCard(BuildContext context, Asset asset) {
    return GestureDetector(
      onTap: () => _showAssetDetail(context, asset),
      child: Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          color: AppColors.card(context),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.05),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Column(
            children: [
              Expanded(child: _buildAssetPreview(context, asset)),
              Padding(
                padding: const EdgeInsets.all(8),
                child: Row(
                  children: [
                    _buildAssetTypeIcon(asset.type),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        asset.name ?? _getAssetTypeName(asset.type),
                        style: const TextStyle(fontSize: 11),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAssetPreview(BuildContext context, Asset asset) {
    switch (asset.type) {
      case AssetType.image:
        return Image.network(
          asset.thumbnail ?? asset.url,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => Container(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: const Icon(Icons.image, color: Colors.grey),
          ),
        );
      case AssetType.video:
        return Stack(
          fit: StackFit.expand,
          children: [
            asset.thumbnail != null
                ? Image.network(
                    asset.thumbnail!,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) =>
                        Container(color: Theme.of(context).colorScheme.surfaceContainerHighest),
                  )
                : Container(color: Theme.of(context).colorScheme.surfaceContainerHighest),
            Center(
              child: Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.5),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.play_arrow,
                  color: Colors.white,
                  size: 20,
                ),
              ),
            ),
          ],
        );
      case AssetType.script:
        return Container(
          color: Colors.blue.shade50,
          child: const Center(
            child: Icon(Icons.description, color: Colors.blue, size: 32),
          ),
        );
    }
  }

  Widget _buildAssetTypeIcon(AssetType type) {
    IconData icon;
    Color color;

    switch (type) {
      case AssetType.image:
        icon = Icons.image;
        color = Colors.green;
        break;
      case AssetType.video:
        icon = Icons.videocam;
        color = Colors.red;
        break;
      case AssetType.script:
        icon = Icons.description;
        color = Colors.blue;
        break;
    }

    return Icon(icon, size: 14, color: color);
  }

  String _getAssetTypeName(AssetType type) {
    switch (type) {
      case AssetType.image:
        return '图片';
      case AssetType.video:
        return '视频';
      case AssetType.script:
        return '脚本';
    }
  }

  void _showAssetDetail(BuildContext context, Asset asset) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => Container(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                _buildAssetTypeIcon(asset.type),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    asset.name ?? '素材',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 20),
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: _buildAssetPreview(context, asset),
              ),
            ),
            const SizedBox(height: 20),
          ],
        ),
      ),
    );
  }

  void _showUploadDialog(BuildContext context) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => Container(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              assetPickTitle,
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            const Text(assetPickNotice, style: TextStyle(fontSize: 13, color: Colors.black54)),
            const SizedBox(height: 12),
            ListTile(
              leading: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.green.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.photo_library, color: Colors.green),
              ),
              title: const Text(assetGalleryTitle),
              subtitle: const Text(assetGallerySubtitle),
              onTap: () => _pickImage(context, ImageSource.gallery),
            ),
            ListTile(
              leading: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.red.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.camera_alt, color: Colors.red),
              ),
              title: const Text(assetCameraTitle),
              subtitle: const Text(assetCameraSubtitle),
              onTap: () => _pickImage(context, ImageSource.camera),
            ),
            const SizedBox(height: 20),
          ],
        ),
      ),
    );
  }

  Future<void> _pickImage(
    BuildContext context,
    ImageSource source,
  ) async {
    final picker = ImagePicker();

    try {
      final XFile? image = await picker.pickImage(source: source);

      if (image != null) {
        if (!context.mounted) return;
        final size = await image.length();
        final check = checkLocalImage(name: image.name.isNotEmpty ? image.name : image.path, sizeBytes: size);
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(check.message)));
        if (!check.ok) return;
        // 上传尚未开通：不调用 uploadAsset，不刷新列表，也不提示上传成功。
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(friendlyError(e, fallback: '没有选到可用图片，请稍后重试'))));
      }
    }
  }
}
