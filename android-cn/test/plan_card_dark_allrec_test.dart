// 诊断报告 P2-02b：深色模式下「我的」页的套餐卡不能是白底（白卡配浅灰字看不清）。
import 'package:contentflow_cn/core/app_theme.dart';
import 'package:contentflow_cn/features/account/plan_usage_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('dark mode: the plan card background is dark, not white', (t) async {
    await t.pumpWidget(ProviderScope(
      overrides: [subscriptionStatusProvider.overrideWith((ref) => Future.error(Exception('offline')))],
      child: MaterialApp(
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: ThemeMode.dark,
        home: const Scaffold(body: PlanUsageCard()),
      ),
    ));
    await t.pump();
    final box = t.widgetList<Container>(find.descendant(of: find.byType(PlanUsageCard), matching: find.byType(Container)))
        .map((c) => c.decoration)
        .whereType<BoxDecoration>()
        .first;
    expect(box.color, isNot(Colors.white));
    expect(box.color!.computeLuminance(), lessThan(0.3));
  });
}
