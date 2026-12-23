import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/features/create/image_recognize_result_card.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('拍照识别结果解析 aiLabel，缺字段时在 aiGenerated 为真时回退默认标识', () {
    final labeled = ImageRecognizeResult.fromJson({
      'summary': '桌上台灯',
      'visibleText': '暖光',
      'topics': ['台灯'],
      'notice': '识别结果只根据这张图片整理，发布前请人工核对。',
      'aiGenerated': true,
      'aiLabel': '【本内容由 AI 生成】',
    });
    expect(labeled.aiLabel, '【本内容由 AI 生成】');
    expect(labeled.aiGenerated, isTrue);

    final snake = ImageRecognizeResult.fromJson({
      'summary': '窗边绿植',
      'ai_generated': true,
      'ai_label': '【本内容由 AI 生成】',
    });
    expect(snake.aiLabel, '【本内容由 AI 生成】');

    final fallback = ImageRecognizeResult.fromJson({
      'summary': '一杯咖啡',
      'aiGenerated': true,
    });
    expect(fallback.aiLabel, kDomesticAiTextLabel);
  });

  testWidgets('拍照识别结果卡片展示 AI 生成标识、摘要、图中文字、主题和核对提示', (tester) async {
    final result = ImageRecognizeResult.fromJson({
      'summary': '桌上台灯',
      'visibleText': '暖光',
      'topics': ['台灯', '书桌'],
      'notice': '识别结果只根据这张图片整理，发布前请人工核对。',
      'aiGenerated': true,
      'aiLabel': '【本内容由 AI 生成】',
    });
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ImageRecognizeResultCard(result: result))));
    expect(find.text('识别结果'), findsOneWidget);
    expect(find.byKey(const ValueKey('recognize-ai-label')), findsOneWidget);
    expect(find.text('【本内容由 AI 生成】'), findsOneWidget);
    expect(find.text('桌上台灯'), findsOneWidget);
    expect(find.text('图中文字：暖光'), findsOneWidget);
    expect(find.text('可写主题'), findsOneWidget);
    expect(find.text('· 台灯'), findsOneWidget);
    expect(find.text('识别结果只根据这张图片整理，发布前请人工核对。'), findsOneWidget);
  });
}
