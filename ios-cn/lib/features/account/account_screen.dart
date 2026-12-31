import '../../core/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import '../../core/refresh_workspace.dart';
import '../../data/models.dart';
import 'plan_usage_screen.dart';
import '../video/ai_short_video.dart';
import '../phase1/phase1_hub.dart';
import '../viral_lab/viral_lab_screen.dart';
import '../inbox/inbox_screen.dart';
import '../team/team_board_screen.dart';
import '../invoice/invoice_screen.dart';
import '../invoice/invoice_admin_screen.dart';
import '../../core/error_text.dart';
import '../../config/cn_config.dart';
import 'package:contentflow_cn/core/friendly_error.dart';
import '../auth/legal_links.dart';

class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final userAsync = ref.watch(userProvider);

    return Scaffold(
            body: SafeArea(
        child: userAsync.when(
          // 下拉刷新时留着已经显示的资料，避免整页闪回加载中。
          skipLoadingOnReload: true,
          data: (user) => _buildContent(context, ref, user),
          loading: () => const CfLoading(),
          error: (e, _) => _buildLoadError(context, ref, e),
        ),
      ),
    );
  }

  /// 失败后再拉一次用户信息。下拉和「重试」都走这里。
  Future<void> _reloadUser(WidgetRef ref) async {
    ref.invalidate(videoWalletProvider);
    ref.invalidate(videoJobsProvider);
    final pending = ref.refresh(userProvider.future);
    try {
      await Future.wait([
        pending,
        ref.read(videoWalletProvider.future),
        ref.read(videoJobsProvider.future),
      ]);
    } catch (_) {
      // 错误交给对应模块显示，这里结束刷新指示器。
    }
  }

  Widget _buildLoadError(BuildContext context, WidgetRef ref, Object error) {
    return RefreshIndicator(
      onRefresh: () => _reloadUser(ref),
      child: LayoutBuilder(
        builder: (context, constraints) {
          return ListView(
            key: const ValueKey('account-error'),
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              SizedBox(
                height: constraints.maxHeight,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.cloud_off_outlined, size: 48, color: Colors.grey.shade400),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 32),
                      child: Text(
                        friendlyError(error),
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 16, color: Colors.grey.shade800),
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      key: const ValueKey('account-retry'),
                      style: FilledButton.styleFrom(minimumSize: const Size(128, 44)),
                      onPressed: () => _reloadUser(ref),
                      child: const Text('重试'),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildContent(BuildContext context, WidgetRef ref, User user) {
    return RefreshIndicator(
      onRefresh: () => _reloadUser(ref),
      child: CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        // Header
        SliverToBoxAdapter(child: _buildHeader(context, user)),

        // Upgrade Banner
        if (user.plan == 'free')
          SliverToBoxAdapter(child: _buildUpgradeBanner(context)),

        // Usage
        const SliverToBoxAdapter(child: PlanUsageCard()),
        const SliverToBoxAdapter(child: AiShortVideoSection()),

        // Menu Items
        SliverToBoxAdapter(child: _buildSectionTitle('功能')),
        SliverToBoxAdapter(
          child: _buildMenuItem(context, Icons.people, '团队管理', '团队成员请在网页端管理'),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(context, Icons.key, '连接设置', '平台授权在网页端完成'),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.hub_outlined,
            '分发与复盘',
            '公众号凭证、合规规则包、数据回流和分镜',
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const Phase1HubScreen())),
          ),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.local_fire_department_outlined,
            '爆款实验室',
            '诊断文案评分，并复刻到草稿箱',
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ViralLabScreen())),
          ),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.inbox_outlined,
            '互动收件箱',
            '评论和私信只存草稿，不会自动外发',
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InboxScreen())),
          ),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.leaderboard_outlined,
            '团队产出看板',
            '查看本工作区成员产出和内容状态',
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TeamBoardScreen())),
          ),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.receipt_long_outlined,
            '申请开票',
            '已支付订单可申请数电发票',
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InvoiceScreen())),
          ),
        ),
        if (user.canManageWorkspace)
          SliverToBoxAdapter(
            child: _buildMenuItem(
              context,
              Icons.fact_check_outlined,
              '开票审核',
              '只处理当前工作区的开票申请',
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InvoiceAdminScreen())),
            ),
          ),

        SliverToBoxAdapter(child: _buildSectionTitle('设置')),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.info_outline,
            '关于多端燕',
            '',
            onTap: () => showDialog<void>(
              context: context,
              builder: (dialogContext) => AlertDialog(
                title: const Text('关于多端燕'),
                content: const Text('内容分发与数据洞察工具。AI 生成内容需人工审核后发布。'),
                actions: [
                  TextButton(
                    onPressed: () {
                      Navigator.pop(dialogContext);
                      showLicensePage(
                        context: context,
                        applicationName: '多端燕',
                        applicationLegalese: '内容分发与数据洞察工具。AI 生成内容需人工审核后发布。',
                      );
                    },
                    child: const Text('查看许可'),
                  ),
                  TextButton(
                    onPressed: () => Navigator.pop(dialogContext),
                    child: const Text('关闭'),
                  ),
                ],
              ),
            ),
          ),
        ),

        // 隐私与账号：原来 App 里没有隐私政策链接，也没有注销入口
        SliverToBoxAdapter(child: _buildSectionTitle('隐私与账号')),
        SliverToBoxAdapter(
          child: _buildLinkItem(context, Icons.privacy_tip_outlined, '隐私政策', AppConfig.privacyUrl),
        ),
        SliverToBoxAdapter(
          child: _buildLinkItem(context, Icons.description_outlined, '用户协议', AppConfig.termsUrl),
        ),
        SliverToBoxAdapter(child: _buildDeleteAccountItem(context, ref)),

        SliverToBoxAdapter(child: _buildLogoutButton(context, ref)),

        const SliverToBoxAdapter(child: SizedBox(height: 100)),
      ],
      ),
    );
  }

  Widget _buildHeader(BuildContext context, User user) {
    return Container(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          Icon(Icons.account_circle_outlined, size: 30, color: Theme.of(context).colorScheme.primary),
          const SizedBox(height: 16),
          // Avatar
          CircleAvatar(
            radius: 50,
            backgroundColor: Theme.of(
              context,
            ).primaryColor.withValues(alpha: 0.1),
            backgroundImage: user.avatar != null
                ? NetworkImage(user.avatar!)
                : null,
            child: user.avatar == null
                ? Text(
                    user.name.trim().isEmpty ? '创' : user.name.trim().substring(0, 1),
                    style: TextStyle(
                      fontSize: 32,
                      color: Theme.of(context).primaryColor,
                    ),
                  )
                : null,
          ),
          const SizedBox(height: 12),
          Text(
            user.identityLine,
            key: const ValueKey('account-identity'),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
          ),
          if (user.contactLine.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              user.contactLine,
              key: const ValueKey('account-contact'),
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
            ),
          ],
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            decoration: BoxDecoration(
              color: _getPlanColor(user.plan).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Text(
              user.planText,
              style: TextStyle(
                color: _getPlanColor(user.plan),
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Color _getPlanColor(String plan) {
    switch (plan) {
      case 'enterprise':
        return Colors.purple;
      case 'pro':
        return Colors.orange;
      default:
        return Colors.grey;
    }
  }

  Widget _buildUpgradeBanner(BuildContext context) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [Colors.orange.shade400, Colors.red.shade400],
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          const Icon(Icons.rocket_launch, color: Colors.white, size: 32),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '当前为免费版',
                  style: TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                    fontSize: 16,
                  ),
                ),
                Text(
                  '套餐与升级请在网页端管理',
                  style: TextStyle(color: Colors.white.withValues(alpha: 0.8)),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
      child: Text(
        title,
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.bold,
          color: Colors.grey,
        ),
      ),
    );
  }

  Widget _buildMenuItem(
    BuildContext context,
    IconData icon,
    String title,
    String subtitle, {
    VoidCallback? onTap,
  }) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
      child: Material(
      color: AppColors.card(context),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        leading: Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: Theme.of(context).primaryColor.withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Icon(icon, color: Theme.of(context).primaryColor),
        ),
        title: Text(title),
        subtitle: subtitle.isNotEmpty ? Text(subtitle) : null,
        trailing: onTap == null
            ? null
            : const Icon(Icons.chevron_right, color: Colors.grey),
        onTap: onTap,
      ),
      ),
    );
  }

  /// 隐私政策 / 用户协议：直接打开完整页面，复制链接留作辅助。
  Widget _buildLinkItem(BuildContext context, IconData icon, String title, String url) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
      child: Material(
      color: AppColors.card(context),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        leading: Icon(icon, color: Theme.of(context).primaryColor),
        title: Text(title),
        subtitle: Text(url, maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: const Icon(Icons.chevron_right, color: Colors.grey),
        onTap: () => openLegalPage(context, title, url),
        onLongPress: () => showLegalSheet(context, title, url),
      ),
      ),
    );
  }

  /// 注销账号：调用后端已有的注销接口（不可恢复）。手机号注册或需要短信验证的账号，引导到网页端注销。
  Widget _buildDeleteAccountItem(BuildContext context, WidgetRef ref) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
      child: Material(
      color: AppColors.card(context),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        leading: const Icon(Icons.person_remove_outlined, color: Colors.red),
        title: const Text('注销账号', style: TextStyle(color: Colors.red)),
        subtitle: const Text('永久删除账号与个人信息，不可恢复'),
        trailing: const Icon(Icons.chevron_right, color: Colors.grey),
        onTap: () => _confirmDeleteAccount(context, ref),
      ),
      ),
    );
  }

  Future<void> _confirmDeleteAccount(BuildContext context, WidgetRef ref) async {
    final deleted = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const DeleteAccountDialog(),
    );
    if (deleted != true) return;
    clearAccountCaches(ref);
    ref.invalidate(authStateProvider);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('账号已注销')));
    }
  }

  Widget _buildLogoutButton(BuildContext context, WidgetRef ref) {
    return Container(
      margin: const EdgeInsets.all(20),
      child: SizedBox(
        width: double.infinity,
        child: OutlinedButton.icon(
          onPressed: () {
            showDialog(
              context: context,
              builder: (context) => AlertDialog(
                title: const Text('退出登录'),
                content: const Text('确定要退出登录吗?'),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('取消'),
                  ),
                  TextButton(
                    onPressed: () async {
                      Navigator.pop(context);
                      await ref.read(apiClientProvider).clearToken();
                      clearAccountCaches(ref);
                      ref.invalidate(authStateProvider);
                      if (context.mounted) {
                        ScaffoldMessenger.of(
                          context,
                        ).showSnackBar(const SnackBar(content: Text('已退出登录')));
                      }
                    },
                    child: const Text(
                      '确定',
                      style: TextStyle(color: Colors.red),
                    ),
                  ),
                ],
              ),
            );
          },
          icon: const Icon(Icons.logout, color: Colors.red),
          label: const Text('退出登录', style: TextStyle(color: Colors.red)),
          style: OutlinedButton.styleFrom(
            padding: const EdgeInsets.symmetric(vertical: 14),
            side: const BorderSide(color: Colors.red),
          ),
        ),
      ),
    );
  }

}

/// 注销确认弹窗自己创建并释放密码输入控制器。
/// 退场动画结束、弹窗真正卸载后才 dispose，避免 TextField 仍在监听已释放的 controller。
class DeleteAccountDialog extends ConsumerStatefulWidget {
  const DeleteAccountDialog({super.key});

  @override
  ConsumerState<DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends ConsumerState<DeleteAccountDialog> {
  late final TextEditingController _passwordController;
  var _acknowledged = false;
  var _submitting = false;
  String? _errorText;

  @override
  void initState() {
    super.initState();
    _passwordController = TextEditingController();
  }

  @override
  void dispose() {
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _errorText = null;
    });
    try {
      await ref.read(apiClientProvider).deleteAccount(password: _passwordController.text);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _errorText = friendlyError(e, fallback: '注销失败，请稍后重试，或到网页端「设置 → 账号与数据」注销');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('注销账号'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('注销后账号、内容与个人信息将被删除且无法恢复；订单与支付记录依法保留。'),
            const SizedBox(height: 12),
            TextField(
              key: const ValueKey('delete-account-password'),
              controller: _passwordController,
              obscureText: true,
              decoration: const InputDecoration(labelText: '登录密码（手机号注册的账号可不填）', border: OutlineInputBorder()),
            ),
            CheckboxListTile(
              key: const ValueKey('delete-account-ack'),
              contentPadding: EdgeInsets.zero,
              value: _acknowledged,
              onChanged: _submitting ? null : (v) => setState(() => _acknowledged = v ?? false),
              title: const Text('我已了解注销后果'),
            ),
            if (_errorText != null) ...[
              const SizedBox(height: 8),
              Text(_errorText!, key: const ValueKey('delete-account-error'), style: const TextStyle(color: Colors.red)),
            ],
            const SizedBox(height: 4),
            SelectableText(
              '也可以在网页端「设置 → 账号与数据」中注销：${AppConfig.accountSettingsUrl}',
              style: const TextStyle(fontSize: 12, color: Colors.grey),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.pop(context, false),
          child: const Text('取消'),
        ),
        TextButton(
          onPressed: _acknowledged && !_submitting ? _submit : null,
          child: Text(_submitting ? '正在注销' : '确认注销', style: const TextStyle(color: Colors.red)),
        ),
      ],
    );
  }
}
