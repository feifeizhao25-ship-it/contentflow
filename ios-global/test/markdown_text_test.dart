import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:contentflow_global/core/markdown_text.dart';

String _visible(WidgetTester tester) {
  final texts = tester.widgetList<RichText>(find.byType(RichText)).map((w) => w.text.toPlainText());
  return texts.join('\n');
}

void main() {
  const sample = '# 冬日选题\n\n## 选题一：**围炉煮茶**\n- 开头用 *一句提问*\n- 结尾放 `#冬天` 标签\n1. 第一步\n> 小提示\n[查看原文](https://example.invalid)\n---\n普通一行';

  testWidgets('Markdown 符号不原样显示（P0-14）', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: SingleChildScrollView(child: MarkdownText(sample)))));
    final shown = _visible(tester);
    expect(shown, contains('冬日选题'));
    expect(shown, contains('选题一：围炉煮茶'));
    expect(shown, contains('开头用 一句提问'));
    expect(shown, contains('查看原文'));
    expect(shown, isNot(contains('# ')));
    expect(shown, isNot(contains('**')));
    expect(shown, isNot(contains('`')));
    expect(shown, isNot(contains('](')));
    expect(shown, isNot(contains('---')));
  });

  test('朗读/复制用纯文本去掉符号', () {
    final plain = plainFromMarkdown(sample);
    expect(plain, contains('冬日选题'));
    expect(plain, contains('选题一：围炉煮茶'));
    expect(plain, contains('结尾放 #冬天 标签'));
    expect(plain, isNot(contains('**')));
    expect(plain, isNot(contains('## ')));
    expect(plain, isNot(contains('](')));
  });

  test('没有 Markdown 的文字保持原样', () {
    expect(plainFromMarkdown('第一行\n第二行'), '第一行\n第二行');
  });
}
