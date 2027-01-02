import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_cn/core/stream_throttle.dart';
import 'package:contentflow_cn/widgets/calm_error_card.dart';
import 'package:contentflow_cn/widgets/structured_answer_card.dart';

void main() {
  testWidgets('P0 CalmErrorCard renders without Theme and fires callbacks', (tester) async {
    var reloaded = false;
    var backed = false;
    await tester.pumpWidget(
      CalmErrorCard(onReload: () => reloaded = true, onBack: () => backed = true),
    );
    expect(find.byKey(const Key('cf-calm-error-card')), findsOneWidget);
    await tester.tap(find.byKey(const Key('cf-calm-error-reload')));
    await tester.tap(find.byKey(const Key('cf-calm-error-back')));
    expect(reloaded, isTrue);
    expect(backed, isTrue);
  });

  test('P2 StreamThrottle coalesces rapid token chunks within 60ms', () async {
    final emitted = <String>[];
    final throttle = StreamThrottle(interval: const Duration(milliseconds: 60), onEmit: emitted.add);
    throttle.push('多端燕');
    throttle.push('智能改写');
    expect(emitted, isEmpty);
    await Future<void>.delayed(const Duration(milliseconds: 90));
    expect(emitted, ['多端燕智能改写']);
    throttle.dispose();
  });

  testWidgets('P2 CfStructuredAnswerCard parses JSON and renders card', (tester) async {
    final model = CfStructuredCardModel.parse(
      '{"headline":"小红书3秒钩子改写","summary_tags":["小红书","合规"],"sections":[{"icon":"pen","title":"开篇","bullets":["痛点直击"]}],"citations":["GB 45438-2025"]}',
    );
    expect(model.headline, '小红书3秒钩子改写');
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: CfStructuredAnswerCard(model: model))));
    expect(find.byKey(const Key('cf-structured-answer-card')), findsOneWidget);
  });
}
