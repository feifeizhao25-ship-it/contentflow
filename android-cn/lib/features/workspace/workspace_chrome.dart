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

/// 安卓端使用系统返回和应用栏，筛选做成可点的芯片。
const bool kCnIosChrome = false;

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
      appBar: AppBar(
        title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: actions,
      ),
      floatingActionButton: floatingActionButton,
      body: SafeArea(child: body),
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
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          for (final option in options)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: FilterChip(
                label: Text(option.$2),
                selected: value == option.$1,
                onSelected: (_) => onChanged(option.$1),
              ),
            ),
        ],
      ),
    );
  }
}
