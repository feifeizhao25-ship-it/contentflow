import 'package:flutter/material.dart';

import 'app_theme.dart';

/// 必要规则收进极轻的说明弹窗，页面上只留 ⓘ。
class InfoTip extends StatelessWidget {
  const InfoTip({super.key, required this.title, required this.body, this.iconColor});

  final String title;
  final String body;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: title,
      visualDensity: VisualDensity.compact,
      icon: Icon(Icons.info_outline, size: 18, color: iconColor ?? AppTheme.textWeak),
      onPressed: () {
        showModalBottomSheet<void>(
          context: context,
          showDragHandle: true,
          builder: (sheetContext) => Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
                const SizedBox(height: 8),
                Text(body, style: const TextStyle(fontSize: 13, height: 1.55, color: AppTheme.textSecondary)),
              ],
            ),
          ),
        );
      },
    );
  }
}
