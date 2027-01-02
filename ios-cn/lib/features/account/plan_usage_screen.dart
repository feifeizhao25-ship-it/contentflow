import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:in_app_purchase/in_app_purchase.dart';

import '../../config/cn_config.dart';
import '../../core/billing_order_fields.dart';
import '../../core/error_text.dart';
import '../../core/friendly_error.dart';
import '../invoice/invoice_screen.dart';
import '../../core/plan_names.dart';
import '../../core/providers.dart';
import '../../data/subscription_status.dart';

/// 套餐与用量：全部来自服务端 GET /billing/subscription，没有本地推算或占位数字。
final subscriptionStatusProvider = FutureProvider.autoDispose<SubscriptionStatus>((ref) {
  return ref.read(apiClientProvider).getSubscriptionStatus();
});

final billingPlansProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final payload = await ref.read(apiClientProvider).getBillingPlans();
  final plans = payload['plans'];
  if (plans is! List) return const [];
  return plans.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
});

final upgradeQuotesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final payload = await ref.read(apiClientProvider).getUpgradeQuotes();
  final quotes = payload['quotes'];
  if (quotes is! List) return const [];
  return quotes.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
});

String _num(int n) {
  final s = n.abs().toString();
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
    b.write(s[i]);
  }
  return n < 0 ? '-$b' : b.toString();
}

String _planName(String plan) => chinaPlanName(plan);

String _money(dynamic value) {
  final n = value is num ? value.toDouble() : double.tryParse('$value');
  if (n == null) return '—';
  return n == n.roundToDouble() ? '¥${n.toStringAsFixed(0)}' : '¥${n.toStringAsFixed(2)}';
}

String _date(DateTime d) => '${d.year}年${d.month}月${d.day}日';

String _limit(int v) => v == -1 ? '不限' : _num(v);

/// 账号页里的紧凑卡片：显示本月 AI 额度，点开进入完整页面。
class PlanUsageCard extends ConsumerWidget {
  const PlanUsageCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(subscriptionStatusProvider);
    return Container(
      margin: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
      child: Semantics(
        button: true,
        label: '套餐与用量',
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PlanUsageScreen())),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  const Expanded(child: Text('套餐与用量', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold))),
                  const Icon(Icons.chevron_right, color: Colors.grey),
                ]),
                const SizedBox(height: 12),
                status.when(
                  loading: () => const LinearProgressIndicator(value: 0.0),
                  error: (_, __) => const Text('暂时无法获取套餐与用量，请稍后重试', style: TextStyle(color: Colors.grey)),
                  data: (s) => _AiBar(status: s),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _AiBar extends StatelessWidget {
  final SubscriptionStatus status;
  final bool showTitle;
  const _AiBar({required this.status, this.showTitle = true});

  @override
  Widget build(BuildContext context) {
    final t = status.aiTokens;
    final fraction = t.fraction;
    final String summary;
    if (status.quotaUnconfirmed) {
      summary = '额度待确认';
    } else if (t.unlimited) {
      summary = '本月已用 {used} 令牌（不限量）'.replaceAll('{used}', _num(t.used)); // zh-gate:allow Dart 插值变量名，非显示文本
    } else {
      summary = '本月已用 {used} / {limit} 令牌'.replaceAll('{used}', _num(t.used)).replaceAll('{limit}', _num(t.limit)); // zh-gate:allow Dart 插值变量名，非显示文本
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (showTitle) ...[
          Text('本月 AI 额度', style: const TextStyle(fontSize: 13, color: Color(0xFF52525B))),
          const SizedBox(height: 8),
        ],
        Text(summary, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, height: 1.3)),
        const SizedBox(height: 8),
        if (fraction != null && !status.quotaUnconfirmed)
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: fraction,
              minHeight: 8,
              backgroundColor: const Color(0xFFE4E4E7),
              valueColor: AlwaysStoppedAnimation(fraction > 0.8 ? const Color(0xFFB91C1C) : const Color(0xFF4F46E5)),
            ),
          ),
      ],
    );
  }
}

class PlanUsageScreen extends ConsumerWidget {
  const PlanUsageScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(subscriptionStatusProvider);
    final plans = ref.watch(billingPlansProvider);
    final quotes = ref.watch(upgradeQuotesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('套餐与用量')),
      body: status.when(
        loading: () => const CfLoading(),
        error: (_, __) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Text('暂时无法获取套餐与用量，请稍后重试', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () {
                  ref.invalidate(subscriptionStatusProvider);
                  ref.invalidate(billingPlansProvider);
                  ref.invalidate(upgradeQuotesProvider);
                },
                child: const Text('重试'),
              ),
            ]),
          ),
        ),
        data: (s) => _Body(status: s, plans: plans, quotes: quotes),
      ),
    );
  }
}

class _Body extends ConsumerWidget {
  final SubscriptionStatus status;
  final AsyncValue<List<Map<String, dynamic>>> plans;
  final AsyncValue<List<Map<String, dynamic>>> quotes;
  const _Body({required this.status, required this.plans, required this.quotes});

  Future<void> _buy(BuildContext context, WidgetRef ref, Map<String, dynamic> plan) async {
    final id = '${plan['id'] ?? ''}';
    if (id.isEmpty || id == 'free' || isCustomOrEnterprisePlan(plan)) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('企业定制版请联系顾问咨询，暂不支持应用内开通')));
      return;
    }
    try {
      final statusMap = await ref.read(apiClientProvider).getPaymentStatus();
      if (statusMap['apple'] != true) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${statusMap['appleNotice'] ?? '苹果内购共享密钥尚未配置，未开通套餐'}')));
        return;
      }
      final store = InAppPurchase.instance;
      if (!await store.isAvailable()) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('当前设备无法连接 App Store，套餐未变更')));
        return;
      }
      final productId = 'cn.fenfaxia.$id.monthly';
      final response = await store.queryProductDetails({productId});
      if (response.productDetails.isEmpty) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('App Store 还没有这个套餐商品，未发起购买')));
        return;
      }
      final product = response.productDetails.first;
      final completer = Completer<PurchaseDetails>();
      late final StreamSubscription<List<PurchaseDetails>> sub;
      sub = store.purchaseStream.listen((purchases) {
        for (final purchase in purchases) {
          if (purchase.productID != productId) continue;
          if (purchase.status == PurchaseStatus.pending) continue;
          if (!completer.isCompleted) completer.complete(purchase);
        }
      });
      final started = await store.buyNonConsumable(purchaseParam: PurchaseParam(productDetails: product));
      if (!started) {
        await sub.cancel();
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('未能打开 App Store 购买页，套餐未变更')));
        return;
      }
      final purchase = await completer.future.timeout(const Duration(minutes: 3));
      await sub.cancel();
      if (purchase.pendingCompletePurchase) {
        await store.completePurchase(purchase);
      }
      if (purchase.status != PurchaseStatus.purchased && purchase.status != PurchaseStatus.restored) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('购买未完成，套餐未变更。可以稍后重试。')));
        return;
      }
      final receipt = purchase.verificationData.serverVerificationData;
      final transactionId = purchase.purchaseID ?? '';
      if (receipt.isEmpty || transactionId.isEmpty) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('没有拿到可核验的票据，套餐未变更')));
        return;
      }
      final verified = await ref.read(apiClientProvider).verifyIapReceipt(
            receipt: receipt,
            productId: productId,
            transactionId: transactionId,
          );
      if (!context.mounted) return;
      ref.invalidate(subscriptionStatusProvider);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${verified['notice'] ?? '服务端已核验票据'}')));
    } catch (error) {
      if (!context.mounted) return;
      final hint = friendlyError(error, fallback: '购买未完成。请稍后重试，不会重复开通。');
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(hint)));
    }
  }

  Widget _row(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(children: [
          Expanded(child: Text(label)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ]),
      );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = status.limits;
    final pending = status.quotaUnconfirmed;
    String lim(String key) => pending ? '待确认' : (l.containsKey(key) ? _limit(l[key]!) : '—');
    final t = status.aiTokens;
    final remaining = t.unlimited ? '不限' : _num(t.remaining);
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('当前套餐', style: const TextStyle(color: Colors.grey)),
              const SizedBox(height: 4),
              Text(_planName(status.plan), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
              if (status.expired) ...[
                const SizedBox(height: 8),
                Text('套餐已到期，现按免费版额度计算', style: const TextStyle(color: Colors.red)),
              ],
              if (status.renewalDate != null && !status.expired) ...[
                const SizedBox(height: 8),
                Text('套餐有效期至 {date}'.replaceAll('{date}', _date(status.renewalDate!))), // zh-gate:allow Dart 插值变量名，非显示文本
              ],
              if (status.renewalNotice != null) ...[
                const SizedBox(height: 8),
                Text(status.renewalNotice!, style: const TextStyle(color: Colors.black54)),
              ],
            ]),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('本月 AI 额度', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              _AiBar(status: status, showTitle: false),
              const SizedBox(height: 8),
              if (!pending) _row('剩余令牌', remaining),
              if (t.reserved > 0) _row('生成中占用', _num(t.reserved)),
              if (t.imageTokenEquivalent != null)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text('生成 1 张图片计 {n} 令牌。'.replaceAll('{n}', _num(t.imageTokenEquivalent!)), style: const TextStyle(fontSize: 12, color: Colors.black54)),
                ),
              const SizedBox(height: 4),
              Text('统计月份 {period}（北京时间自然月）。'.replaceAll('{period}', status.period), style: const TextStyle(fontSize: 12, color: Colors.black54)), // zh-gate:allow Dart 插值变量名，非显示文本
            ]),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('套餐上限', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              _row('平台账号数', lim('max_accounts')),
              _row('每月发布条数', lim('max_publishes_monthly')),
              _row('团队成员数', l.containsKey('max_members') ? _limit(l['max_members']!) : '—'),
              _row('存储空间', l.containsKey('max_storage_gb') ? (l['max_storage_gb'] == -1 ? '不限' : '${l['max_storage_gb']} GB') : '—'),
              const SizedBox(height: 4),
              Text('这里只显示套餐的上限；已发布条数等用量暂未在此显示。', style: const TextStyle(fontSize: 12, color: Colors.black54)),
            ]),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Expanded(child: Text('可购套餐与升级补差价', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold))),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(999)),
                  child: const Text('草稿，待主人定', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF92400E))),
                ),
              ]),
              const SizedBox(height: 8),
              const Text('价格和补差价以后端实时报价为准。iOS 通过 App Store 购买，支付完成后由服务端核验票据。未配置共享密钥时不会假装开通。'),
              const SizedBox(height: 8),
              plans.when(
                loading: () => const LinearProgressIndicator(),
                error: (_, __) => const Text('暂时无法读取套餐列表，请稍后重试'),
                data: (items) {
                  if (items.isEmpty) return const Text('暂时没有可展示的套餐');
                  final quoteRows = quotes.asData?.value ?? const <Map<String, dynamic>>[];
                  return Column(
                    children: [
                      for (final plan in items)
                        _PlanTile(
                          plan: plan,
                          currentPlan: status.plan,
                          quote: quoteRows.cast<Map<String, dynamic>?>().firstWhere(
                                (item) => item?['planId'] == plan['id'],
                                orElse: () => null,
                              ),
                          onPay: () => _buy(context, ref, plan),
                        ),
                    ],
                  );
                },
              ),
              if (quotes.hasError) const Padding(padding: EdgeInsets.only(top: 8), child: Text('暂时无法读取升级补差价，请稍后重试')),
              const SizedBox(height: 8),
              SelectableText('网页端支付地址：${AppConfig.pricingUrl}'),
              const SizedBox(height: 12),
              OutlinedButton(
                key: const ValueKey('plan-invoice-entry'),
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InvoiceScreen())),
                child: const Text('查看已支付订单并申请开票'),
              ),
            ]),
          ),
        ),
      ],
    );
  }
}

class _PlanTile extends StatelessWidget {
  final Map<String, dynamic> plan;
  final String currentPlan;
  final Map<String, dynamic>? quote;
  final VoidCallback? onPay;
  const _PlanTile({required this.plan, required this.currentPlan, required this.quote, this.onPay});

  @override
  Widget build(BuildContext context) {
    final id = '${plan['id'] ?? ''}';
    final name = '${plan['name'] ?? chinaPlanName(id)}';
    final monthly = plan['priceMonthlyCny'];
    final features = (plan['features'] as List? ?? const []).map((item) => '$item').where((item) => item.trim().isNotEmpty).toList();
    final current = id == currentPlan;
    final custom = isCustomOrEnterprisePlan(plan);
    final upgrade = quote != null && quote!['isUpgrade'] == true;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('$name${current ? ' · 当前套餐' : ''}', style: const TextStyle(fontWeight: FontWeight.bold)),
        Text(monthly == null ? '价格待确认（草稿，待主人定）' : '每月 ${_money(monthly)}（草稿，待主人定）'),
        if (upgrade)
          Text('升级补差价：原价 ${_money(quote!['originalAmount'])}，抵扣 ${_money(quote!['creditAmount'])}，本次应付 ${_money(quote!['payableAmount'])}'),
        for (final feature in features.take(4)) Text('· $feature', style: const TextStyle(fontSize: 12, color: Colors.black54)),
        if (!current && custom)
          const Text('企业定制版请联系顾问咨询，暂不支持应用内开通', style: TextStyle(fontSize: 12, color: Colors.black54)),
        if (!current && !custom && onPay != null)
          TextButton(onPressed: onPay, child: const Text('App Store 购买（草稿，待主人定）')),
        if (!custom)
          const Text('购买后请等待服务端核验，失败时可重试，不会重复开通。', style: TextStyle(fontSize: 12)),
      ]),
    );
  }
}
