import 'package:flutter/material.dart';

import '../../data/api_exception.dart';

class ComplianceColumns {
  final List<String> found;
  final String checkedSummary;
  final List<String> missed;

  const ComplianceColumns({required this.found, required this.checkedSummary, required this.missed});
}

/// 三栏：发现的问题、已检查没问题、这一项没有检查。
ComplianceColumns buildComplianceColumns(ComplianceColumnView view) {
  final found = <String>[
    for (final hit in view.hits) '${hit.blocking ? '拦截' : '风险'}：${hit.reason}',
    for (final hit in view.candidateHits) '候选规则，待审核，不构成已通过：${hit.reason}',
  ];
  final checkedSummary = view.rulesChecked != null
      ? '已检查 ${view.rulesChecked} 条规则。没有命中只说明这批规则没发现，不代表可以发布。'
      : '已按当前启用的规则检查。没有命中只说明这批规则没发现，不代表可以发布。';
  return ComplianceColumns(found: found, checkedSummary: checkedSummary, missed: view.notChecked);
}

class ComplianceColumnsView extends StatelessWidget {
  final ComplianceColumnView view;

  const ComplianceColumnsView({super.key, required this.view});

  @override
  Widget build(BuildContext context) {
    final columns = buildComplianceColumns(view);
    final blocked = view.level == 'violation';
    final risk = view.level == 'risk';
    final headline = blocked
        ? '明确违规，不能发布'
        : risk
            ? '可能有风险，发布前请自行核对'
            : '这批规则未发现明确违规';
    return Container(
      key: const ValueKey('compliance-columns'),
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: blocked
            ? Theme.of(context).colorScheme.error.withValues(alpha: 0.06)
            : risk
                ? Colors.orange.withValues(alpha: 0.08)
                : Theme.of(context).colorScheme.primary.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(headline, style: const TextStyle(fontWeight: FontWeight.w700)),
          if (view.disclaimer.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(view.disclaimer, key: const ValueKey('compliance-disclaimer'), style: const TextStyle(fontSize: 13)),
          ],
          const SizedBox(height: 10),
          const Text('发现的问题', style: TextStyle(fontWeight: FontWeight.w700)),
          if (columns.found.isEmpty)
            const Text('这批已启用的规则没有命中。', style: TextStyle(fontSize: 13))
          else
            for (final line in columns.found)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(line, style: const TextStyle(fontSize: 13)),
              ),
          const SizedBox(height: 10),
          const Text('已检查没问题', style: TextStyle(fontWeight: FontWeight.w700)),
          Text(columns.checkedSummary, key: const ValueKey('compliance-checked'), style: const TextStyle(fontSize: 13)),
          const SizedBox(height: 10),
          const Text('这一项没有检查', key: ValueKey('compliance-not-checked'), style: TextStyle(fontWeight: FontWeight.w700)),
          if (columns.missed.isEmpty)
            const Text('接口没有返回未检查清单。', style: TextStyle(fontSize: 13))
          else
            for (final line in columns.missed)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(line, key: ValueKey('compliance-missed-$line'), style: const TextStyle(fontSize: 13)),
              ),
        ],
      ),
    );
  }
}
