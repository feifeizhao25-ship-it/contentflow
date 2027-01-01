import 'package:flutter/material.dart';

import 'app_theme.dart';

class T1IconTile extends StatelessWidget {
  const T1IconTile({super.key, required this.icon, this.tone});

  final IconData icon;
  final Color? tone;

  @override
  Widget build(BuildContext context) {
    final color = tone ?? Theme.of(context).colorScheme.primary;
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Icon(icon, size: 20, color: color),
    );
  }
}

class T1StatusPill extends StatelessWidget {
  const T1StatusPill({super.key, required this.label, this.tone});

  final String label;
  final Color? tone;

  @override
  Widget build(BuildContext context) {
    final color = tone ?? Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: color, height: 1.5)),
    );
  }
}

class T1KpiTile extends StatelessWidget {
  const T1KpiTile({super.key, required this.label, required this.value, this.icon});

  final String label;
  final String value;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 150,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFECECF3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (icon != null) T1IconTile(icon: icon!),
          const SizedBox(height: 8),
          Text(value, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, height: 34 / 28, fontFeatures: [FontFeature.tabularFigures()])),
          const SizedBox(height: 4),
          Text(label, style: TextStyle(fontSize: 12, color: AppColors.muted(context), height: 1.5)),
        ],
      ),
    );
  }
}

class T1Disclosure extends StatelessWidget {
  const T1Disclosure({super.key, required this.summary, required this.child});

  final String summary;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Theme(
      data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        title: Text(summary, style: TextStyle(fontSize: 13, color: AppColors.muted(context), height: 1.5)),
        children: [Align(alignment: Alignment.centerLeft, child: child)],
      ),
    );
  }
}

class T1ActionRow extends StatelessWidget {
  const T1ActionRow({
    super.key,
    required this.icon,
    required this.title,
    this.reason,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final String? reason;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.inset(context),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFEEEEF5)),
        ),
        child: Row(
          children: [
            T1IconTile(icon: icon),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, height: 1.5)),
                  if (reason != null && reason!.isNotEmpty)
                    Text(reason!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: AppColors.muted(context), height: 1.5)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded),
          ],
        ),
      ),
    );
  }
}
