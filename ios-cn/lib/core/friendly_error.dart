import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'app_theme.dart';

const String kLoadingMessage = '正在加载。如果一直停在这里，请检查网络，然后返回重试。你的内容没有被发出。';

/// 生产环境不用红色错误屏。崩溃时给出下一步，不把内容发出去。
void installFriendlyErrorWidget() {
  ErrorWidget.builder = (FlutterErrorDetails details) {
    if (kDebugMode) {
      FlutterError.presentError(details);
    }
    return const FriendlyCrashCard();
  };
}

class FriendlyCrashCard extends StatelessWidget {
  const FriendlyCrashCard({super.key, this.onReload});

  final VoidCallback? onReload;

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: ColoredBox(
        color: AppTheme.pageBg,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 360),
            child: Container(
              margin: const EdgeInsets.all(24),
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: AppTheme.amberSoft,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFFED7AA)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.refresh_rounded, color: AppTheme.amberInk, size: 28),
                  const SizedBox(height: 12),
                  const Text(
                    '这一页暂时打不开',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    '请重新加载。你的内容没有被发出。',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, height: 1.5, color: AppTheme.textSecondary),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: onReload ?? () {},
                    style: FilledButton.styleFrom(backgroundColor: AppTheme.brand, foregroundColor: Colors.white),
                    child: const Text('重新加载'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class CfLoading extends StatelessWidget {
  const CfLoading({super.key, this.message = kLoadingMessage});
  final String message;

  @override
  Widget build(BuildContext context) {
    return const CfSkeletonList();
  }
}

class CfSkeleton extends StatelessWidget {
  const CfSkeleton({super.key, this.height = 16, this.width, this.radius = 8});

  final double height;
  final double? width;
  final double radius;

  @override
  Widget build(BuildContext context) {
    return _Shimmer(
      child: Container(
        height: height,
        width: width,
        decoration: BoxDecoration(
          color: const Color(0xFFE8E8F0),
          borderRadius: BorderRadius.circular(radius),
        ),
      ),
    );
  }
}

class CfSkeletonList extends StatelessWidget {
  const CfSkeletonList({super.key, this.cards = 3});

  final int cards;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          for (var i = 0; i < cards; i++) ...[
            const CfSkeleton(height: 88, radius: 16),
            const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }
}

class _Shimmer extends StatefulWidget {
  const _Shimmer({required this.child});
  final Widget child;

  @override
  State<_Shimmer> createState() => _ShimmerState();
}

class _ShimmerState extends State<_Shimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        return Opacity(opacity: 0.55 + (_controller.value * 0.35), child: child);
      },
      child: widget.child,
    );
  }
}

class CfBrokenImage extends StatelessWidget {
  const CfBrokenImage({super.key, this.label = '图片暂不可用'});

  final String label;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: const Color(0xFFF4F4F8),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.image_not_supported_outlined, color: AppTheme.textWeak),
            const SizedBox(height: 6),
            Text(label, style: const TextStyle(fontSize: 12, color: AppTheme.textWeak)),
          ],
        ),
      ),
    );
  }
}
