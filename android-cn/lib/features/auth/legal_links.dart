import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/cn_config.dart';

/// 登录和注册页上的《用户协议》《隐私政策》。点开后直接打开完整协议页，复制链接只作辅助。
class LegalLinkRow extends StatelessWidget {
  const LegalLinkRow({super.key});

  @override
  Widget build(BuildContext context) {
    return Wrap(
      alignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        TextButton(
          key: const ValueKey('link-terms'),
          onPressed: () => openLegalPage(context, '用户协议', AppConfig.termsUrl),
          child: const Text('《用户协议》'),
        ),
        Text('和', style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        TextButton(
          key: const ValueKey('link-privacy'),
          onPressed: () => openLegalPage(context, '隐私政策', AppConfig.privacyUrl),
          child: const Text('《隐私政策》'),
        ),
      ],
    );
  }
}

Future<void> openLegalPage(BuildContext context, String title, String url) async {
  final uri = Uri.tryParse(url);
  var opened = false;
  if (uri != null) {
    try {
      opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      opened = false;
    }
  }
  if (opened || !context.mounted) return;
  await showLegalSheet(context, title, url);
}

Future<void> showLegalSheet(BuildContext context, String title, String url) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (sheetContext) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Text('没能直接打开完整协议页。可以再试一次，或复制链接后用浏览器打开。', style: TextStyle(fontSize: 13, color: Colors.grey.shade700)),
            const SizedBox(height: 12),
            SelectableText(url, key: ValueKey('legal-url-$title')),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () async {
                    await Clipboard.setData(ClipboardData(text: url));
                    if (sheetContext.mounted) Navigator.pop(sheetContext);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('已复制$title链接')));
                    }
                  },
                  child: const Text('复制链接'),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: () async {
                    final uri = Uri.tryParse(url);
                    if (uri != null) {
                      await launchUrl(uri, mode: LaunchMode.externalApplication);
                    }
                  },
                  child: const Text('打开完整页面'),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}
