import 'package:flutter/material.dart';

/// 备案位。编号只来自编译参数，仓库里不写文号。空则显示「未配置」。
class FilingNumbers {
  final String icpNo;
  final String genaiNo;

  const FilingNumbers({this.icpNo = '', this.genaiNo = ''});

  static const fromEnvironment = FilingNumbers(
    icpNo: String.fromEnvironment('ICP_NO'),
    genaiNo: String.fromEnvironment('GENAI_FILING_NO'),
  );

  String line(String label, String value) => value.trim().isEmpty ? '$label：未配置' : '$label：$value';
}

/// 自动续费说明开关。默认关闭。打开后也不填写周期和价格。
const bool kAutoRenewDisclosureEnabled = bool.fromEnvironment('AUTORENEW_DISCLOSURE_ENABLED', defaultValue: false);

String autoRenewCopy({bool enabled = kAutoRenewDisclosureEnabled}) {
  if (!enabled) {
    return '自动续费说明开关关闭。当前没有自动扣款。周期、价格、取消方式和扣费前提醒待配置。';
  }
  return '自动续费说明已打开，但文案尚未配置。当前没有自动扣款，这里不展示周期、价格或扣费日。';
}

String accountRunLabel({required String status, required String authType, bool? withinPlan}) {
  if (withinPlan == false) return '已暂停（超出套餐名额）';
  if (RegExp(r'placeholder|not_live', caseSensitive: false).hasMatch(authType)) return '未接通';
  if (status == 'expired' || status == 'disabled') return '授权已过期';
  if (status == 'active') return '运行中';
  return '异常';
}

class FilingSlot extends StatelessWidget {
  final FilingNumbers numbers;
  const FilingSlot({super.key, this.numbers = FilingNumbers.fromEnvironment});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 4),
      child: Column(
        key: const ValueKey('filing-slot'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('备案信息', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(numbers.line('ICP 备案号', numbers.icpNo)),
          Text(numbers.line('生成式人工智能备案号', numbers.genaiNo)),
        ],
      ),
    );
  }
}

class AutoRenewNotice extends StatelessWidget {
  final bool enabled;
  const AutoRenewNotice({super.key, this.enabled = kAutoRenewDisclosureEnabled});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 4),
      child: Column(
        key: const ValueKey('autorenew-slot'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('自动续费说明', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(autoRenewCopy(enabled: enabled)),
        ],
      ),
    );
  }
}

class PlatformAuthRow {
  final String name;
  final String platform;
  final String label;

  const PlatformAuthRow({required this.name, required this.platform, required this.label});

  factory PlatformAuthRow.fromJson(Map<String, dynamic> json) {
    final status = '${json['status'] ?? ''}';
    final auth = '${json['auth_type'] ?? json['authType'] ?? ''}';
    final within = json['within_plan'] ?? json['withinPlan'];
    return PlatformAuthRow(
      name: ('${json['account_name'] ?? json['accountName'] ?? ''}').trim().isEmpty ? '未命名账号' : '${json['account_name'] ?? json['accountName']}'.trim(),
      platform: '${json['platform'] ?? ''}',
      label: accountRunLabel(status: status, authType: auth, withinPlan: within is bool ? within : null),
    );
  }
}

class PlatformAuthList extends StatelessWidget {
  final List<PlatformAuthRow> rows;
  const PlatformAuthList({super.key, required this.rows});

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) {
      return const Text('还没有平台授权。未接通的授权会标成「未接通」，不会写成已经可以自动发布。');
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final row in rows)
          Padding(
            key: ValueKey('auth-${row.platform}-${row.name}'),
            padding: const EdgeInsets.only(bottom: 8),
            child: Text('${row.platform.isEmpty ? '平台' : row.platform} · ${row.name} · ${row.label}'),
          ),
      ],
    );
  }
}
