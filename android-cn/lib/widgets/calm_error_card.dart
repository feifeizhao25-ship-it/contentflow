/// 多端燕全局错误处理 — 零红屏优雅降级卡片（对齐 Figma 极简规范，含重新加载与返回）
library;

import 'package:flutter/material.dart';

class CalmErrorCard extends StatelessWidget {
  const CalmErrorCard({super.key, this.onReload, this.onBack});

  final VoidCallback? onReload;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Material(
        key: const Key('cf-calm-error-card'),
        color: const Color(0xFFFAF9F7),
        child: Center(
          child: Container(
            margin: const EdgeInsets.all(24),
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
            decoration: BoxDecoration(
              color: const Color(0xFFFFFFFF),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: const Color(0xFFEBE8E2)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.auto_awesome_outlined, size: 34, color: Color(0xFF4F46E5)),
                const SizedBox(height: 14),
                const Text(
                  '页面加载遇到小状况',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: Color(0xFF1F2329)),
                ),
                const SizedBox(height: 8),
                const Text(
                  '多端燕当前模块暂时未能展示，请返回或重新加载。',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, height: 1.5, color: Color(0xFF646A73)),
                ),
                const SizedBox(height: 18),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextButton(
                      key: const Key('cf-calm-error-back'),
                      onPressed: onBack ?? () {},
                      child: const Text('返回', style: TextStyle(color: Color(0xFF646A73))),
                    ),
                    const SizedBox(width: 12),
                    TextButton(
                      key: const Key('cf-calm-error-reload'),
                      onPressed: onReload ?? () {},
                      style: TextButton.styleFrom(
                        backgroundColor: const Color(0xFF1F2329),
                        foregroundColor: const Color(0xFFFFFFFF),
                        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                      ),
                      child: const Text('重新加载'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
