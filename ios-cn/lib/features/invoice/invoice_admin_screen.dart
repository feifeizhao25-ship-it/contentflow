import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/app_theme.dart';
import '../../core/error_text.dart';
import '../../core/illustrated.dart';
import '../../core/providers.dart';
import '../../data/api_exception.dart';
import '../../data/workspace_models.dart';
import '../workspace/workspace_chrome.dart';

class InvoiceAdminScreen extends ConsumerStatefulWidget {
  const InvoiceAdminScreen({super.key});

  @override
  ConsumerState<InvoiceAdminScreen> createState() => _InvoiceAdminScreenState();
}

class _InvoiceAdminScreenState extends ConsumerState<InvoiceAdminScreen> {
  String _status = 'pending';
  AdminInvoiceList? _list;
  String _error = '';
  bool _loading = true;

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
      final list = await ref.read(apiClientProvider).listAdminInvoices(status: _status);
      if (!mounted) return;
      setState(() {
        _list = list;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      final forbidden = error is ApiException && error.statusCode == 403;
      setState(() {
        _loading = false;
        _error = forbidden ? '没有访问权限。只有工作区所有者或管理员可以处理开票申请。' : friendlyError(error, fallback: '开票申请暂时无法加载');
      });
    }
  }

  Future<void> _issue(AdminInvoiceRow row) async {
    final number = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('标记已开具'),
        content: TextField(
          key: const ValueKey('invoice-number'),
          controller: number,
          decoration: const InputDecoration(labelText: '发票号码'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('确认开具')),
        ],
      ),
    );
    final invoiceNumber = number.text.trim();
    number.dispose();
    if (confirmed != true) return;
    if (invoiceNumber.isEmpty) {
      setState(() => _error = '请填写发票号码');
      return;
    }
    try {
      await ref.read(apiClientProvider).issueAdminInvoice(row.orderNo, invoiceNumber: invoiceNumber);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已标记为开具')));
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = friendlyError(error, fallback: '开具失败，请稍后重试'));
    }
  }

  Future<void> _reject(AdminInvoiceRow row) async {
    final reason = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('驳回开票申请'),
        content: TextField(
          key: const ValueKey('invoice-reject-reason'),
          controller: reason,
          decoration: const InputDecoration(labelText: '驳回原因'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('确认驳回')),
        ],
      ),
    );
    final text = reason.text.trim();
    reason.dispose();
    if (confirmed != true) return;
    if (text.isEmpty) {
      setState(() => _error = '请填写驳回原因');
      return;
    }
    try {
      await ref.read(apiClientProvider).rejectAdminInvoice(row.orderNo, rejectReason: text);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已驳回，申请人可以修改后重新提交')));
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = friendlyError(error, fallback: '驳回失败，请稍后重试'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = _list;
    return WorkspacePage(
      title: '开票审核',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                children: [
                  const Text('这里只显示当前工作区的开票申请。其他工作区的申请不会出现。', style: TextStyle(height: 1.5)),
                  const SizedBox(height: 8),
                  WorkspaceFilterBar(
                    options: const [('pending', '待开票'), ('issued', '已开具'), ('rejected', '已驳回'), ('all', '全部')],
                    value: _status,
                    onChanged: (value) {
                      setState(() => _status = value);
                      _load();
                    },
                  ),
                  if (list != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text('待开票 ${list.pending} · 已开具 ${list.issued} · 已驳回 ${list.rejected}'),
                    ),
                  if (_error.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_error, key: const ValueKey('invoice-admin-error'), style: const TextStyle(color: Color(0xFFB91C1C))),
                    ),
                  if (list != null && list.items.isEmpty)
                    const CfEmptyState(
                      asset: 'assets/images/cf_empty_tasks.webp',
                      title: '当前没有这类开票申请',
                      message: '用户提交申请后会出现在这里。没有申请时不会展示示例订单。',
                    )
                  else if (list != null)
                    for (final row in list.items)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(row.title.isEmpty ? row.productName : row.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                              Text('订单 ${row.orderNo} · ${row.amount.toStringAsFixed(2)} 元 · ${row.invoiceStatusLabel}'),
                              if (row.tenantName.isNotEmpty) Text('工作区 ${row.tenantName}', style: TextStyle(color: AppColors.muted(context))),
                              if (row.taxId.isNotEmpty) Text('税号 ${row.taxId}'),
                              if (row.email.isNotEmpty) Text('邮箱 ${row.email}'),
                              if (row.rejectReason.isNotEmpty) Text('驳回原因：${row.rejectReason}'),
                              if (row.invoiceStatus == 'pending')
                                Row(
                                  children: [
                                    TextButton(
                                      key: ValueKey('invoice-issue-${row.orderNo}'),
                                      onPressed: () => _issue(row),
                                      child: const Text('开具'),
                                    ),
                                    TextButton(
                                      key: ValueKey('invoice-reject-${row.orderNo}'),
                                      onPressed: () => _reject(row),
                                      child: const Text('驳回'),
                                    ),
                                  ],
                                ),
                            ],
                          ),
                        ),
                      ),
                ],
              ),
            ),
    );
  }
}
