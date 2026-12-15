import 'package:dio/dio.dart';

/// 后端产品级每日用量上限：503 + error.code = AI_PRODUCT_DAILY_LIMIT（今天整个产品的 AI 总量用完了）。
/// 界面一律显示这句固定中文：不展示金额，不展示后端原文，也不给「重试」。
const String kAiProductDailyLimitCode = 'AI_PRODUCT_DAILY_LIMIT';
const String kAiTenantDailyLimitCode = 'AI_DAILY_LIMIT';
const String kAiProductDailyLimitMessage = '今天的 AI 额度已用完，请明天再试。';

/// 合规检查命中的一条规则（发布前检查拦截时由后端放在 error.compliance.hits 里）。
class ComplianceHit {
  final String ruleId;
  final bool blocking;
  final String reason;
  final List<String> matchedTerms;
  final String label;

  const ComplianceHit({required this.ruleId, required this.blocking, required this.reason, this.matchedTerms = const [], this.label = ''});

  static List<ComplianceHit> parseList(Object? raw) {
    if (raw is! List) return const [];
    final out = <ComplianceHit>[];
    for (final item in raw) {
      if (item is! Map) continue;
      final reason = item['reason'];
      if (reason is! String || reason.isEmpty) continue;
      final terms = item['matchedTerms'];
      out.add(ComplianceHit(
        ruleId: item['ruleId'] is String ? item['ruleId'] as String : '',
        blocking: item['severity'] == 'block',
        reason: reason,
        matchedTerms: terms is List ? terms.whereType<String>().toList() : const [],
        label: item['label'] is String ? (item['label'] as String).trim() : '',
      ));
    }
    return out;
  }
}

/// 合规结果三栏的数据：发现的问题、已检查条数、没有检查的项目。
class ComplianceColumnView {
  final String level;
  final String disclaimer;
  final int? rulesChecked;
  final List<ComplianceHit> hits;
  final List<ComplianceHit> candidateHits;
  final List<String> notChecked;

  const ComplianceColumnView({
    this.level = '',
    this.disclaimer = '',
    this.rulesChecked,
    this.hits = const [],
    this.candidateHits = const [],
    this.notChecked = const [],
  });

  bool get hasContent =>
      level.isNotEmpty || disclaimer.isNotEmpty || hits.isNotEmpty || candidateHits.isNotEmpty || notChecked.isNotEmpty || rulesChecked != null;

  static List<String> _strings(Object? raw) {
    if (raw is! List) return const [];
    return raw.whereType<String>().map((item) => item.trim()).where((item) => item.isNotEmpty).toList();
  }

  static ComplianceColumnView? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final levelRaw = raw['level'];
    final level = levelRaw == 'violation' || levelRaw == 'risk' || levelRaw == 'clear' ? levelRaw as String : '';
    final rulesRaw = raw['rulesChecked'] ?? raw['rules_checked'];
    final view = ComplianceColumnView(
      level: level,
      disclaimer: raw['disclaimer'] is String ? (raw['disclaimer'] as String).trim() : '',
      rulesChecked: rulesRaw is num ? rulesRaw.toInt() : null,
      hits: ComplianceHit.parseList(raw['hits']),
      candidateHits: ComplianceHit.parseList(raw['candidateHits'] ?? raw['candidate_hits']),
      notChecked: _strings(raw['notChecked'] ?? raw['not_checked']),
    );
    return view.hasContent ? view : null;
  }
}

class ApiException implements Exception {
  final String message;
  final int? statusCode;

  /// 被合规检查拦下时命中的规则；其他错误为空。
  final List<ComplianceHit> hits;

  /// 三栏结果。接口没给合规块时为空。
  final ComplianceColumnView? complianceView;

  /// True when the connection or the response timed out (the apps offer a retry for these).
  final bool timedOut;

  /// True when the server said today's product-level AI quota is used up (AI_PRODUCT_DAILY_LIMIT).
  /// Retrying cannot help until tomorrow, so the screens turn off generation instead of offering a retry.
  final bool dailyLimit;

  ApiException(this.message, {this.statusCode, this.timedOut = false, this.hits = const [], this.dailyLimit = false, this.complianceView});

  /// 响应体是否带每日用量上限错误码：信封 `{error: {code}}`、Nest 原始体 `{error: 'CODE'}` 或 `{code}`。
  static bool _isDailyLimitCode(Object? value) =>
      value == kAiProductDailyLimitCode || value == kAiTenantDailyLimitCode;

    static bool isDailyLimitBody(Object? data) {
    if (data is! Map) return false;
    final err = data['error'];
    if (err is Map && _isDailyLimitCode(err['code'])) return true;
    return _isDailyLimitCode(err) || _isDailyLimitCode(data['code']);
  }

  /// 按状态码给出中文说明（后端没有给出可展示的中文原因时使用）。
  static String statusMessage(int? statusCode) {
    switch (statusCode) {
      case 400:
        return '提交的内容不符合要求，请修改主题后重试';
      case 401:
        return '登录已失效，请重新登录';
      case 402:
      case 403:
        return '当前套餐或权限不足，请在网页端查看套餐';
      case 404:
        return '没有找到对应的内容';
      case 409:
        return '操作冲突，请稍后重试';
      case 422:
        return '提交的内容格式不对，请检查后重试';
      case 429:
        return '请求太频繁或本月额度已用完，请稍后再试';
      default:
        if (statusCode != null && statusCode >= 500) {
          return '服务暂时不可用，请稍后重试';
        }
        return '服务器响应异常';
    }
  }

  factory ApiException.fromDio(DioException error) {
    final statusCode = error.response?.statusCode;
    final data = error.response?.data;
    // 每日用量上限：一律用固定中文，不看后端 message（将来可能带数字）。
    if (isDailyLimitBody(data)) {
      return ApiException(kAiProductDailyLimitMessage, statusCode: statusCode, dailyLimit: true);
    }
    // 后端信封是 { success: false, error: { message } }，message 可能是字符串或字符串数组；
    // 只取中文，英文原文不上屏。
    if (data is Map<String, dynamic>) {
      final err = data['error'];
      final raw = err is Map ? err['message'] : (data['message'] ?? err);
      final msg = raw is List ? raw.whereType<String>().join('；') : raw;
      if (msg is String && RegExp(r'[\u4e00-\u9fff]').hasMatch(msg)) {
        final compliance = err is Map ? err['compliance'] : null;
        final view = ComplianceColumnView.tryParse(compliance);
        return ApiException(
          msg,
          statusCode: statusCode,
          hits: view?.hits ?? const [],
          complianceView: view,
        );
      }
    }

    switch (error.type) {
      case DioExceptionType.connectionTimeout:
        return ApiException('连接超时，请检查网络', statusCode: statusCode, timedOut: true);
      case DioExceptionType.sendTimeout:
        return ApiException('请求发送超时', statusCode: statusCode, timedOut: true);
      case DioExceptionType.receiveTimeout:
        return ApiException('响应超时，请稍后重试', statusCode: statusCode, timedOut: true);
      case DioExceptionType.badResponse:
        return ApiException(statusMessage(statusCode), statusCode: statusCode);
      case DioExceptionType.cancel:
        return ApiException('请求已取消', statusCode: statusCode);
      case DioExceptionType.badCertificate:
        return ApiException('证书校验失败', statusCode: statusCode);
      case DioExceptionType.connectionError:
        return ApiException('网络连接失败', statusCode: statusCode);
      case DioExceptionType.unknown:
        return ApiException('请求失败，请稍后再试', statusCode: statusCode);
      default:
        return ApiException('响应处理超时，请稍后重试', statusCode: statusCode);
    }
  }

  @override
  String toString() => message;
}
