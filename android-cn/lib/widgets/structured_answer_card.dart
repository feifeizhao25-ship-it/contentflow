/// 多端燕 Figma 编排级结构化创作卡片（容错解析 + 骨架屏加载态）
library;

import 'dart:convert';

import 'package:flutter/material.dart';

class CfStructuredSection {
  const CfStructuredSection({required this.icon, required this.title, required this.bullets});
  final String icon;
  final String title;
  final List<String> bullets;
}

class CfStructuredCardModel {
  const CfStructuredCardModel({
    required this.headline,
    required this.summaryTags,
    required this.sections,
    required this.citations,
    required this.disclaimer,
  });

  final String headline;
  final List<String> summaryTags;
  final List<CfStructuredSection> sections;
  final List<String> citations;
  final String disclaimer;

  static const String defaultDisclaimer = '以上内容由多端燕 AI 辅助生成，发布前请复核各平台最新合规规则。';

  static CfStructuredCardModel parse(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isNotEmpty) {
      final start = trimmed.indexOf('{');
      final end = trimmed.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try {
          final decoded = jsonDecode(trimmed.substring(start, end + 1));
          if (decoded is Map<String, dynamic> && (decoded['headline']?.toString().isNotEmpty ?? false)) {
            return CfStructuredCardModel(
              headline: decoded['headline'].toString(),
              summaryTags: (decoded['summary_tags'] as List?)?.map((item) => item.toString()).take(4).toList() ?? <String>[],
              sections: (decoded['sections'] as List? ?? const [])
                  .whereType<Map>()
                  .map(
                    (m) => CfStructuredSection(
                      icon: m['icon']?.toString() ?? 'pen',
                      title: m['title']?.toString() ?? '创作建议',
                      bullets: (m['bullets'] as List?)?.map((item) => item.toString()).take(5).toList() ?? <String>[],
                    ),
                  )
                  .toList(),
              citations: (decoded['citations'] as List?)?.map((item) => item.toString()).toList() ?? <String>[],
              disclaimer: decoded['disclaimer']?.toString() ?? defaultDisclaimer,
            );
          }
        } catch (_) {}
      }
    }
    final lines = trimmed
        .split('\n')
        .map((e) => e.replaceFirst(RegExp(r'^[-*•\s]+'), '').trim())
        .where((e) => e.isNotEmpty)
        .toList();
    return CfStructuredCardModel(
      headline: lines.isNotEmpty ? lines.first : '多端燕多平台创作卡片',
      summaryTags: const ['多端适配', '合规优先'],
      sections: [
        CfStructuredSection(
          icon: 'pen',
          title: '可执行要点',
          bullets: lines.length > 1 ? lines.sublist(1).take(5).toList() : (lines.isNotEmpty ? lines : ['明确 3 秒开篇钩子']),
        ),
      ],
      citations: const [],
      disclaimer: defaultDisclaimer,
    );
  }
}

class CfStructuredAnswerCard extends StatelessWidget {
  const CfStructuredAnswerCard({super.key, required this.model, this.loading = false});
  final CfStructuredCardModel model;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return Container(
        key: const Key('cf-structured-card-skeleton'),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFFFAF9F7),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFEBE8E2)),
        ),
        child: const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(height: 18, width: 150, child: ColoredBox(color: Color(0xFFE5E7EB))),
            SizedBox(height: 10),
            SizedBox(height: 12, width: double.infinity, child: ColoredBox(color: Color(0xFFF3F4F6))),
          ],
        ),
      );
    }
    return Container(
      key: const Key('cf-structured-answer-card'),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFFFFFFF),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFEBE8E2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(model.headline, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: Color(0xFF1F2329))),
          if (model.summaryTags.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: model.summaryTags
                  .map(
                    (tag) => Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(color: const Color(0xFFF3F4F6), borderRadius: BorderRadius.circular(999)),
                      child: Text(tag, style: const TextStyle(fontSize: 12, color: Color(0xFF4B5563))),
                    ),
                  )
                  .toList(),
            ),
          ],
          for (final sec in model.sections) ...[
            const SizedBox(height: 12),
            Text(sec.title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF1F2329))),
            const SizedBox(height: 6),
            for (final b in sec.bullets)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text('• $b', style: const TextStyle(fontSize: 13.5, height: 1.5, color: Color(0xFF374151))),
              ),
          ],
          if (model.citations.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text('参考规则：${model.citations.join(" · ")}', style: const TextStyle(fontSize: 12, color: Color(0xFF6B7280))),
          ],
          const SizedBox(height: 8),
          Text(model.disclaimer, style: const TextStyle(fontSize: 11.5, color: Color(0xFF9CA3AF))),
        ],
      ),
    );
  }
}
