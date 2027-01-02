import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/app_theme.dart';
import '../../core/error_text.dart';
import '../../core/illustrated.dart';
import '../../core/providers.dart';
import '../../data/api_exception.dart';
import '../../data/workspace_models.dart';
import '../workspace/workspace_chrome.dart';
import 'invoice_admin_screen.dart';

class InvoiceScreen extends ConsumerStatefulWidget {
  const InvoiceScreen({super.key});

  @override
  ConsumerState<InvoiceScreen> createState() => _InvoiceScreenState();
}

class _InvoiceScreenState extends ConsumerState<InvoiceScreen> {
  InvoiceOrderList? _list;
  String _error = '';
  bool _loading = true;
  bool _canAdmin = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final user = await ref.read(apiClientProvider).getUser();
      final list = await ref.read(apiClientProvider).listInvoiceOrders();
      if (!mounted) return;
      setState(() {
        _canAdmin = user.canManageWorkspace;
        _list = list;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      final forbidden = error is ApiException && error.statusCode == 403;
      setState(() {
        _loading = false;
        _error = forbidden ? '仅工作区所有者或管理员可以申请发票' : friendlyError(error, fallback: '开票订单暂时无法加载');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = _list;
    return WorkspacePage(
      title: '申请开票',
      actions: [
        if (_canAdmin)
          TextButton(
            key: const ValueKey('invoice-admin-entry'),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InvoiceAdminScreen())),
            child: const Text('审核'),
          ),
      ],
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  const WorkspaceBanner(
                    asset: 'assets/images/cf_create_hero.webp',
                    title: '已支付订单开票',
                    subtitle: '只有已支付订单可以申请数电发票。未支付或已退款订单不能申请，审核中的申请不能重复提交。',
                    // 与收件箱横幅同一处理：窄屏（iPhone 390–430pt）下允许副标题完整换行，不再以省略号截断。
                    expandText: true,
                  ),
                  if (_error.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_error, key: const ValueKey('invoice-error'), style: const TextStyle(color: Color(0xFFB91C1C), height: 1.5)),
                    ),
                  if (list != null && list.empty)
                    const CfEmptyState(
                      asset: 'assets/images/cf_empty_tasks.webp',
                      title: '暂无已支付订单',
                      message: '付款成功后，可在此申请数电发票。',
                    )
                  else if (list != null)
                    for (final order in list.orders)
                      Card(
                        child: ListTile(
                          title: Text(order.productName),
                          subtitle: Text('订单 ${order.orderNo}\n金额 ${order.amount.toStringAsFixed(2)} 元 · ${order.invoiceStatusLabel}'
                              '${order.rejectReason.isEmpty ? '' : '\n驳回原因：${order.rejectReason}'}'
                              '${order.invoiceNumber.isEmpty ? '' : '\n发票号码：${order.invoiceNumber}'}'),
                          isThreeLine: true,
                          trailing: order.canApply
                              ? TextButton(
                                  key: ValueKey('invoice-apply-${order.orderNo}'),
                                  onPressed: () async {
                                    await Navigator.of(context).push(MaterialPageRoute(
                                      builder: (_) => InvoiceApplyScreen(order: order),
                                    ));
                                    if (mounted) _load();
                                  },
                                  child: Text(order.invoiceStatus == 'rejected' ? '重新提交' : '申请开票'),
                                )
                              : Text(order.invoiceStatusLabel),
                        ),
                      ),
                ],
              ),
            ),
    );
  }
}

class InvoiceApplyScreen extends ConsumerStatefulWidget {
  const InvoiceApplyScreen({super.key, required this.order});
  final InvoiceOrder order;

  @override
  ConsumerState<InvoiceApplyScreen> createState() => _InvoiceApplyScreenState();
}

class _InvoiceApplyScreenState extends ConsumerState<InvoiceApplyScreen> {
  String _titleType = 'enterprise';
  String _invoiceType = 'electronic_general';
  final _title = TextEditingController();
  final _taxId = TextEditingController();
  final _email = TextEditingController();
  String _error = '';
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _title.text = widget.order.title;
    _email.text = widget.order.email;
  }

  @override
  void dispose() {
    _title.dispose();
    _taxId.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final problem = invoiceFormError(
      titleType: _titleType,
      title: _title.text,
      taxId: _taxId.text,
      invoiceType: _invoiceType,
      email: _email.text,
    );
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await ref.read(apiClientProvider).applyInvoice(widget.order.orderNo, {
        'title_type': _titleType,
        'title': _title.text.trim(),
        'tax_id': _taxId.text.trim().toUpperCase(),
        'invoice_type': _invoiceType,
        'email': _email.text.trim(),
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = friendlyError(error, fallback: '开票申请没有提交成功');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return WorkspacePage(
      title: widget.order.invoiceStatus == 'rejected' ? '重新提交开票' : '填写开票信息',
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          Text('订单 ${widget.order.orderNo} · ${widget.order.productName}', style: TextStyle(color: AppColors.muted(context))),
          if (widget.order.rejectReason.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('上次驳回原因：${widget.order.rejectReason}', style: const TextStyle(color: Color(0xFFB91C1C), height: 1.5)),
          ],
          const SizedBox(height: 12),
          WorkspaceFilterBar(
            options: const [('personal', '个人抬头'), ('enterprise', '企业抬头')],
            value: _titleType,
            onChanged: (value) => setState(() => _titleType = value),
          ),
          const SizedBox(height: 8),
          WorkspaceFilterBar(
            options: const [('electronic_general', '电子普通发票'), ('electronic_special', '电子专用发票')],
            value: _invoiceType,
            onChanged: (value) => setState(() => _invoiceType = value),
          ),
          const SizedBox(height: 12),
          TextField(
            key: const ValueKey('invoice-title'),
            controller: _title,
            decoration: const InputDecoration(labelText: '发票抬头', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 8),
          TextField(
            key: const ValueKey('invoice-tax'),
            controller: _taxId,
            decoration: const InputDecoration(labelText: '纳税人识别号', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 8),
          TextField(
            key: const ValueKey('invoice-email'),
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: '接收邮箱', border: OutlineInputBorder()),
          ),
          if (_error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error, key: const ValueKey('invoice-apply-error'), style: const TextStyle(color: Color(0xFFB91C1C))),
            ),
          const SizedBox(height: 16),
          FilledButton(
            key: const ValueKey('invoice-submit'),
            onPressed: _busy ? null : _submit,
            child: Text(_busy ? '正在提交' : '提交申请'),
          ),
        ],
      ),
    );
  }
}
