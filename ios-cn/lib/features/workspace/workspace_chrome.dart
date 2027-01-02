import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';

import '../../core/app_theme.dart';
import '../../core/illustrated.dart';

/// 工作区页顶部横幅。文字落在左侧纯色区，插画靠右，中间用浅色渐变隔开。
class WorkspaceBanner extends StatelessWidget {
  const WorkspaceBanner({
    super.key,
    required this.asset,
    required this.title,
    required this.subtitle,
    this.expandText = false,
  });

  final String asset;
  final String title;
  final String subtitle;
  final bool expandText;

  @override
  Widget build(BuildContext context) {
    return CfHeroBanner(asset: asset, title: title, subtitle: subtitle, expandText: expandText);
  }
}

/// iOS 端使用大标题和分段控件，返回按钮走系统导航习惯。
const bool kCnIosChrome = true;

class WorkspacePage extends StatelessWidget {
  const WorkspacePage({
    super.key,
    required this.title,
    required this.body,
    this.actions,
    this.floatingActionButton,
  });

  final String title;
  final Widget body;
  final List<Widget>? actions;
  final Widget? floatingActionButton;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.page(context),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 4, 12, 0),
              child: Row(
                children: [
                  CupertinoButton(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    onPressed: () => Navigator.of(context).maybePop(),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(CupertinoIcons.back, size: 22),
                        Text('返回'),
                      ],
                    ),
                  ),
                  const Spacer(),
                  if (actions != null) ...actions!,
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, height: 1.2)),
            ),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }
}

class WorkspaceFilterBar extends StatelessWidget {
  const WorkspaceFilterBar({
    super.key,
    required this.options,
    required this.value,
    required this.onChanged,
  });

  final List<(String, String)> options;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    if (options.length <= 4) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        child: CupertinoSlidingSegmentedControl<String>(
          groupValue: value,
          children: {
            for (final option in options) option.$1: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
              child: Text(option.$2, style: const TextStyle(fontSize: 13)),
            ),
          },
          onValueChanged: (next) {
            if (next != null) onChanged(next);
          },
        ),
      );
    }
    return SizedBox(
      height: 44,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        children: [
          for (final option in options)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: CupertinoButton(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                color: value == option.$1 ? Theme.of(context).colorScheme.primary : AppColors.card(context),
                onPressed: () => onChanged(option.$1),
                child: Text(
                  option.$2,
                  style: TextStyle(
                    fontSize: 13,
                    color: value == option.$1 ? Colors.white : Theme.of(context).colorScheme.onSurface,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
