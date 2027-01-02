import '../../core/illustrated.dart';
import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'local_image.dart';
import '../../core/asset_display.dart';
import '../create/image_recognize_screen.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import '../create/platform_cover.dart';
import '../../core/authenticated_media.dart';
import 'drafts_view.dart';
import '../video/ai_short_video.dart';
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
            // 筛选固定在标题下面。放进滚动区时，首屏会被右下角加号盖住「脚本」。
            _buildFilterTabs(context, ref, selectedType),

            Expanded(
              child: CustomScrollView(
                slivers: [
                  const SliverToBoxAdapter(child: AiShortVideoSection(compact: true)),
                  if (showDrafts)
                    const SliverToBoxAdapter(child: SizedBox(height: 560, child: DraftsView()))
                  else
                    SliverToBoxAdapter(
                      child: assetsAsync.when(
                        data: (assets) => _buildAssetsGrid(context, ref, assets, shrinkWrap: true),
                        loading: () => const Padding(padding: EdgeInsets.all(24), child: CfSkeletonList()),
                        error: (error, _) => Padding(padding: const EdgeInsets.all(24), child: Text(friendlyError(error))),
                      ),
                    ),
                  // 给右下角加号留出空档，最后一行素材可以滚到按钮上面再点。
                  const SliverToBoxAdapter(child: SizedBox(height: 88)),
                ],
              ),
            ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton(
        key: const ValueKey('asset-add'),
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
            key: const ValueKey('asset-recognize'),
            tooltip: '拍照识别',
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ImageRecognizeScreen())),
            icon: const Icon(Icons.document_scanner_outlined),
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
    return Padding(
      key: const ValueKey('asset-filters'),
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
      child: Row(
        children: [
          Expanded(child: _buildFilterChip(context, ref, null, '全部', selectedType)),
          Expanded(
            child: FilterChip(
              key: const ValueKey('drafts-chip'),
              label: const Text('草稿'),
              selected: ref.watch(showDraftsProvider),
              onSelected: (_) {
                ref.read(showDraftsProvider.notifier).state = true;
                ref.invalidate(contentDraftsProvider);
              },
              selectedColor: Theme.of(context).primaryColor.withValues(alpha: 0.2),
              checkmarkColor: Theme.of(context).primaryColor,
              // 选中态用背景色区分，不显示勾选图标，避免窄屏挤掉「部」字。
              showCheckmark: false,
              labelPadding: const EdgeInsets.symmetric(horizontal: 2),
              padding: const EdgeInsets.symmetric(horizontal: 4),
            ),
          ),
          Expanded(child: _buildFilterChip(context, ref, AssetType.image, '图片', selectedType)),
          Expanded(child: _buildFilterChip(context, ref, AssetType.video, '视频', selectedType)),
          Expanded(child: _buildFilterChip(context, ref, AssetType.script, '脚本', selectedType)),
        ],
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
      key: ValueKey('asset-filter-$label'),
      label: Text(label),
      selected: isSelected,
      onSelected: (_) {
        ref.read(showDraftsProvider.notifier).state = false;
        ref.read(selectedAssetTypeProvider.notifier).state = type;
        ref.invalidate(assetsProvider);
      },
      selectedColor: Theme.of(context).primaryColor.withValues(alpha: 0.2),
      checkmarkColor: Theme.of(context).primaryColor,
      // 选中态用背景色区分，不显示勾选图标，避免窄屏挤掉「部」字。
      showCheckmark: false,
      labelPadding: const EdgeInsets.symmetric(horizontal: 2),
      padding: const EdgeInsets.symmetric(horizontal: 4),
    );
  }

  Widget _buildAssetsGrid(BuildContext context, WidgetRef ref, List<Asset> assets, {bool shrinkWrap = false}) {
    if (assets.isEmpty) {
      return Padding(
        padding: const EdgeInsets.all(24),
        child: CfEmptyState(
          asset: 'assets/images/cf_empty_assets.webp',
          title: '暂无素材',
          message: '',
          action: FilledButton(onPressed: () => ref.read(currentTabProvider.notifier).state = 1, child: const Text('去创作')),
        ),
      );
    }

    return GridView.builder(
      shrinkWrap: shrinkWrap,
      physics: shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      padding: const EdgeInsets.all(20),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        crossAxisSpacing: 12,
        mainAxisSpacing: 12,
      ),
      itemCount: assets.length,
      itemBuilder: (context, index) => RepaintBoundary(child: _buildAssetCard(context, assets[index])),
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
                        friendlyAssetName(asset),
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
        {
          final link = asset.thumbnail ?? asset.url;
          if (link.isEmpty) {
            return const Icon(Icons.image, color: Colors.grey);
          }
          return buildCoverImage(context, link);
        }
      case AssetType.video:
        return Stack(
          fit: StackFit.expand,
          children: [
            asset.thumbnail != null
                ? AppNetworkImage(
                    url: asset.thumbnail!,
                    fit: BoxFit.cover,
                    errorBuilder: (_) =>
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
                    friendlyAssetName(asset),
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
