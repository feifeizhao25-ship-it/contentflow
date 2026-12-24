// 素材库首屏：右下角加号不能盖住「脚本」。筛选要一直能点到，新建入口也还在。
import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/features/assets/assets_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _wallet = VideoWallet(
  balanceSeconds: 6,
  notice: '不列入会员，单独计费，单条最长 20 秒',
  paymentNotice: '当前为模拟支付，未接入真实扣款',
  includedInMembership: false,
);

const _labels = ['全部', '草稿', '图片', '视频', '脚本'];

Finder _chip(String label) => label == '草稿' ? find.byKey(const ValueKey('drafts-chip')) : find.byKey(ValueKey('asset-filter-$label'));

void _expectFiltersClearOfFab(WidgetTester tester) {
  final fab = tester.getRect(find.byKey(const ValueKey('asset-add')));
  final view = tester.view.physicalSize / tester.view.devicePixelRatio;
  for (final label in _labels) {
    final chip = _chip(label);
    expect(chip, findsOneWidget, reason: '看不到「$label」');
    expect(chip.hitTestable(), findsOneWidget, reason: '「$label」点不到');
    final rect = tester.getRect(chip);
    expect(rect.overlaps(fab), isFalse, reason: '「$label」被加号挡住');
    expect(rect.left, greaterThanOrEqualTo(0));
    expect(rect.top, greaterThanOrEqualTo(0));
    expect(rect.right, lessThanOrEqualTo(view.width + 0.5));
    expect(rect.bottom, lessThanOrEqualTo(view.height + 0.5));
  }
}

void main() {
  Future<void> pumpAssets(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        assetsProvider.overrideWith((ref) async => <Asset>[]),
        videoWalletProvider.overrideWith((ref) async => _wallet),
        videoJobsProvider.overrideWith((ref) async => <VideoJob>[]),
      ],
      child: const MaterialApp(home: AssetsScreen()),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('窄屏首屏和滚动后，脚本等筛选都露在加号外面且能点', (tester) async {
    await pumpAssets(tester, const Size(360, 780));

    _expectFiltersClearOfFab(tester);
    final before = tester.getRect(find.byKey(const ValueKey('asset-filter-脚本')));

    await tester.drag(find.byType(CustomScrollView), const Offset(0, -420));
    await tester.pumpAndSettle();
    _expectFiltersClearOfFab(tester);
    expect(tester.getRect(find.byKey(const ValueKey('asset-filter-脚本'))), before);

    await tester.tap(find.byKey(const ValueKey('asset-filter-脚本')));
    await tester.pumpAndSettle();
    expect(tester.widget<FilterChip>(find.byKey(const ValueKey('asset-filter-脚本'))).selected, isTrue);
    expect(find.text('选择本地图片'), findsNothing);

    await tester.tap(find.byKey(const ValueKey('asset-add')));
    await tester.pumpAndSettle();
    expect(find.text('选择本地图片'), findsOneWidget);
    expect(find.text('从相册选择图片'), findsOneWidget);
  });

  testWidgets('复测截图尺寸下脚本完整可点，生成短视频也不会被加号盖住', (tester) async {
    await pumpAssets(tester, const Size(390, 844));
    _expectFiltersClearOfFab(tester);
    expect(find.byKey(const ValueKey('ai-short-video-banner')), findsOneWidget);
    expect(find.text('暂无素材'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('ai-short-video-banner')));
    await tester.pumpAndSettle();
    final generate = find.text('生成短视频');
    expect(generate, findsOneWidget);
    for (var i = 0; i < 12; i++) {
      final rect = tester.getRect(generate);
      final fab = tester.getRect(find.byKey(const ValueKey('asset-add')));
      final onScreen = rect.top >= 0 && rect.bottom <= 844 && !rect.overlaps(fab);
      if (onScreen) break;
      await tester.drag(find.byType(CustomScrollView), const Offset(0, -140));
      await tester.pumpAndSettle();
    }
    final settled = tester.getRect(generate);
    expect(settled.top, greaterThanOrEqualTo(0));
    expect(settled.bottom, lessThanOrEqualTo(844));
    expect(settled.overlaps(tester.getRect(find.byKey(const ValueKey('asset-add')))), isFalse);
    expect(generate.hitTestable(), findsOneWidget);
    _expectFiltersClearOfFab(tester);
  });
}
