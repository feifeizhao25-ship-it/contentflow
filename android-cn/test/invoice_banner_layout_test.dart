import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/data/workspace_models.dart';
import 'package:contentflow_cn/features/invoice/invoice_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// 苹果二轮真机实测：开票页顶部横幅副标题被省略号截断。
/// 在 iPhone 常见逻辑宽度（390 / 393 / 430pt）下，副标题必须完整显示。
class _InvoiceApi extends ApiClient {
  _InvoiceApi() : super(TokenStorage(), baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<User> getUser() async => User(
        id: 'u',
        name: '小林',
        plan: 'pro',
        role: 'owner',
        apiUsage: 0,
        apiLimit: 1000,
        storageUsage: 0,
        storageLimit: 500,
      );

  @override
  Future<InvoiceOrderList> listInvoiceOrders() async => const InvoiceOrderList(orders: [], empty: true);
}

const _subtitle = '只有已支付订单可以申请数电发票。未支付或已退款订单不能申请，审核中的申请不能重复提交。';

Future<void> _pumpInvoice(WidgetTester tester, double width) async {
  tester.view.physicalSize = Size(width, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [apiClientProvider.overrideWithValue(_InvoiceApi())],
    child: const MaterialApp(home: InvoiceScreen()),
  ));
  await tester.pumpAndSettle();
}

void main() {
  for (final width in const [390.0, 393.0, 430.0]) {
    testWidgets('开票页顶部横幅副标题在 ${width.toInt()}pt 宽度下完整显示、不截断', (tester) async {
      await _pumpInvoice(tester, width);

      expect(tester.takeException(), isNull);
      final finder = find.text(_subtitle);
      expect(finder, findsOneWidget);

      final paragraph = tester.renderObject<RenderParagraph>(finder);
      expect(paragraph.didExceedMaxLines, isFalse, reason: '副标题不应被省略号截断');
      expect(paragraph.size.width, lessThanOrEqualTo(width));

      // 副标题完整排版所需高度应与实际高度一致（没有被行数上限裁掉）。
      final full = TextPainter(
        text: paragraph.text,
        textDirection: TextDirection.ltr,
        textScaler: paragraph.textScaler,
      )..layout(maxWidth: paragraph.size.width);
      expect(paragraph.size.height, greaterThanOrEqualTo(full.height - 0.5), reason: '副标题高度不足以容纳全部文字');
      full.dispose();
    });
  }
}
