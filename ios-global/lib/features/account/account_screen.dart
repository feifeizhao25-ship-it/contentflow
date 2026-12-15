import 'package:flutter/material.dart';
import '../../core/app_theme.dart';
import '../../core/illustrated_gl.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import '../../data/models.dart';
import 'plan_usage_screen.dart';
import 'package:contentflow_global/core/friendly_error.dart';

class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final userAsync = ref.watch(userProvider);

    return Scaffold(
      backgroundColor: AppColors.page(context),
      body: SafeArea(
        child: userAsync.when(
          data: (user) => _buildContent(context, ref, user),
          loading: () => const CfLoading(),
          error: (e, _) => Center(child: Text('Failed to load: $e')),
        ),
      ),
    );
  }

  Widget _buildContent(BuildContext context, WidgetRef ref, User user) {
    return CustomScrollView(
      slivers: [
        // Header
        SliverToBoxAdapter(child: _buildHeader(context, user)),

        // Upgrade Banner
        if (user.plan == 'free')
          SliverToBoxAdapter(child: _buildUpgradeBanner(context)),

        // Usage
        const SliverToBoxAdapter(child: PlanUsageCard()),

        // Menu Items
        SliverToBoxAdapter(child: _buildSectionTitle('Features')),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.people,
            'Team management',
            'Manage team members',
          ),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(
            context,
            Icons.key,
            'API settings',
            'Manage API keys',
          ),
        ),

        SliverToBoxAdapter(child: _buildSectionTitle('Settings')),
        SliverToBoxAdapter(
          child: _buildMenuItem(context, Icons.settings, 'App settings', ''),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(context, Icons.help_outline, 'Help', ''),
        ),
        SliverToBoxAdapter(
          child: _buildMenuItem(context, Icons.info_outline, 'About', ''),
        ),

        SliverToBoxAdapter(child: _buildSectionTitle('Your data')),
        SliverToBoxAdapter(child: _buildExportItem(context, ref)),
        SliverToBoxAdapter(child: _buildDeleteAccountItem(context, ref)),

        SliverToBoxAdapter(child: _buildLogoutButton(context, ref)),

        const SliverToBoxAdapter(child: SizedBox(height: 100)),
      ],
    );
  }

  Widget _buildHeader(BuildContext context, User user) {
    return Container(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          const GlIconBadge(icon: Icons.person_outline),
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
                    user.name.substring(0, 1),
                    style: TextStyle(
                      fontSize: 32,
                      color: Theme.of(context).primaryColor,
                    ),
                  )
                : null,
          ),
          const SizedBox(height: 12),
          Text(
            user.name,
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 4),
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
    // at large text the button moves under the copy instead of squeezing 'Upgrade to Pro' to one word per line
    final big = MediaQuery.textScalerOf(context).scale(14) / 14 > 1.4;
    final copy = <Widget>[
      const Icon(Icons.rocket_launch, color: Colors.white, size: 32),
      const SizedBox(width: 12),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Upgrade to Pro',
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
                fontSize: 16,
              ),
            ),
            Text(
              'Unlock more features',
              style: TextStyle(color: Colors.white.withValues(alpha: 0.8)),
            ),
          ],
        ),
      ),
    ];
    final button = ElevatedButton(
      onPressed: () {
        // TODO: Navigate to upgrade
      },
      style: ElevatedButton.styleFrom(
        backgroundColor: Colors.white,
        foregroundColor: Colors.orange,
      ),
      child: const Text('Upgrade now'),
    );
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [Colors.orange.shade400, Colors.red.shade400],
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: big
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(children: copy),
                const SizedBox(height: 12),
                Align(alignment: Alignment.centerRight, child: button),
              ],
            )
          : Row(children: [...copy, button]),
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
    String subtitle,
  ) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.card(context),
        borderRadius: BorderRadius.circular(12),
      ),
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
        trailing: const Icon(Icons.chevron_right, color: Colors.grey),
        onTap: () {
          // TODO: Navigate
        },
      ),
    );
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
                title: const Text('Sign out'),
                content: const Text('Are you sure you want to sign out?'),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Cancel'),
                  ),
                  TextButton(
                    onPressed: () async {
                      Navigator.pop(context);
                      await ref.read(apiClientProvider).clearToken();
                      ref.invalidate(authStateProvider);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Signed out')),
                        );
                      }
                    },
                    child: const Text(
                      'Confirm',
                      style: TextStyle(color: Colors.red),
                    ),
                  ),
                ],
              ),
            );
          },
          icon: const Icon(Icons.logout, color: Colors.red),
          label: const Text('Sign out', style: TextStyle(color: Colors.red)),
          style: OutlinedButton.styleFrom(
            padding: const EdgeInsets.symmetric(vertical: 14),
            side: const BorderSide(color: Colors.red),
          ),
        ),
      ),
    );
  }

  Widget _buildExportItem(BuildContext context, WidgetRef ref) {
    return ListTile(
      key: const ValueKey('export-my-data'),
      title: const Text('Export my data'),
      subtitle: const Text('Passwords and platform credentials are left out.'),
      onTap: () async {
        try {
          await ref.read(apiClientProvider).exportMyData();
          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Your personal data was retrieved. Passwords and platform credentials were left out.')));
          }
        } catch (_) {
          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Export failed. Try again later.')));
          }
        }
      },
    );
  }

  Widget _buildDeleteAccountItem(BuildContext context, WidgetRef ref) {
    return ListTile(
      key: const ValueKey('delete-account'),
      title: const Text('Delete account'),
      subtitle: const Text('This cannot be undone. Orders and payment records are kept.'),
      onTap: () => _confirmDeleteAccount(context, ref),
    );
  }

  Future<void> _confirmDeleteAccount(BuildContext context, WidgetRef ref) async {
    final passwordController = TextEditingController();
    var acknowledged = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setState) => AlertDialog(
          title: const Text('Delete account'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('The account and personal data are removed. This does not start a payment.'),
              TextField(
                controller: passwordController,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password'),
              ),
              CheckboxListTile(
                value: acknowledged,
                onChanged: (value) => setState(() => acknowledged = value ?? false),
                title: const Text('I understand this cannot be undone'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Cancel')),
            TextButton(
              onPressed: acknowledged ? () => Navigator.pop(dialogContext, true) : null,
              child: const Text('Delete'),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true) return;
    try {
      await ref.read(apiClientProvider).deleteAccount(password: passwordController.text);
      ref.invalidate(authStateProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('The account was deleted.')));
      }
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Delete failed. Try again from the web settings page.')));
      }
    }
  }

}
