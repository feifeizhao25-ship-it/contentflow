import 'package:flutter/material.dart';

import '../../data/models.dart';

/// 拍照识别结果：摘要、图中文字、可写主题、核对提示，以及 AI 生成标识。
class ImageRecognizeResultCard extends StatelessWidget {
  const ImageRecognizeResultCard({super.key, required this.result});

  final ImageRecognizeResult result;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey('recognize-result-card'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE4E4E7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('识别结果', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          if (result.aiLabel.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              key: const ValueKey('recognize-ai-label'),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xFFEEF2FF),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                result.aiLabel,
                style: const TextStyle(color: Color(0xFF3730A3), fontWeight: FontWeight.w700, height: 1.3),
              ),
            ),
          ],
          if (result.summary.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(result.summary, style: const TextStyle(fontSize: 15, height: 1.5)),
          ],
          if (result.visibleText.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('图中文字：${result.visibleText}', style: const TextStyle(height: 1.5)),
          ],
          if (result.topics.isNotEmpty) ...[
            const SizedBox(height: 8),
            const Text('可写主题', style: TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            for (final topic in result.topics) Text('· $topic'),
          ],
          if (result.notice.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(result.notice, style: const TextStyle(fontSize: 12, color: Color(0xFF52525B), height: 1.4)),
          ],
        ],
      ),
    );
  }
}
