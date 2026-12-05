import 'package:dio/dio.dart';

/// Product-level daily AI limit: HTTP 503 with error.code = AI_PRODUCT_DAILY_LIMIT.
/// The UI always shows this fixed sentence: no amounts, no raw server text, no retry.
const String kAiProductDailyLimitCode = 'AI_PRODUCT_DAILY_LIMIT';
const String kAiTenantDailyLimitCode = 'AI_DAILY_LIMIT';
const String kAiProductDailyLimitMessage = "Today's AI usage limit has been reached. Please try again tomorrow.";

class ApiException implements Exception {
  final String message;
  final int? statusCode;

  /// True when the connection or the response timed out (the apps offer a retry for these).
  final bool timedOut;

  /// True when the server said today's product-level AI quota is used up (AI_PRODUCT_DAILY_LIMIT).
  /// Retrying cannot help until tomorrow, so the screens turn generation off instead of offering a retry.
  final bool dailyLimit;

  ApiException(this.message, {this.statusCode, this.timedOut = false, this.dailyLimit = false});

  /// Whether a response body carries the daily-limit code: envelope `{error: {code}}`,
  /// raw Nest body `{error: 'CODE'}`, or `{code}`.
  static bool _isDailyLimitCode(Object? value) =>
      value == kAiProductDailyLimitCode || value == kAiTenantDailyLimitCode;

    static bool isDailyLimitBody(Object? data) {
    if (data is! Map) return false;
    final err = data['error'];
    if (err is Map && _isDailyLimitCode(err['code'])) return true;
    return _isDailyLimitCode(err) || _isDailyLimitCode(data['code']);
  }

  // i18n guard: never surface raw Chinese backend messages (international build).
  static final RegExp _cjk = RegExp(r'[\u4e00-\u9fff]');

  static String sanitizeServerMessage(String raw, int? statusCode) {
    final msg = raw.trim();
    if (msg.isNotEmpty && !_cjk.hasMatch(msg)) return msg;
    switch (statusCode) {
      case 400:
        return 'Invalid request. Please check your input.';
      case 401:
        return 'Incorrect email or password.';
      case 403:
        return 'Access denied.';
      case 404:
        return 'Not found.';
      case 409:
        return 'This account already exists.';
      case 422:
        return 'Invalid input. Please check and try again.';
      case 429:
        return 'Too many attempts. Please try again later.';
      default:
        return 'Server error${statusCode != null ? ' ($statusCode)' : ''}. Please try again later.';
    }
  }

  /// Plain-English message for an HTTP status when the server gave nothing usable to show.
  static String statusMessage(int? statusCode) {
    switch (statusCode) {
      case 400:
        return 'The request was not accepted. Please check your topic and try again.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 402:
      case 403:
        return 'Your plan does not include this. Check your plan on the web dashboard.';
      case 404:
        return 'Not found.';
      case 409:
        return 'This action conflicts with another request. Please try again.';
      case 422:
        return 'Invalid input. Please check and try again.';
      case 429:
        return 'Too many requests, or your monthly quota is used up. Please try again later.';
      default:
        if (statusCode != null && statusCode >= 500) {
          return 'The service is temporarily unavailable. Please try again later.';
        }
        return 'Unexpected server response.';
    }
  }

  factory ApiException.fromDio(DioException error) {
    final statusCode = error.response?.statusCode;
    final data = error.response?.data;
    // Daily limit: always the fixed English sentence; never the server's own text (it may carry numbers).
    if (isDailyLimitBody(data)) {
      return ApiException(kAiProductDailyLimitMessage, statusCode: statusCode, dailyLimit: true);
    }
    if (data is Map<String, dynamic>) {
      final msg = data['message'] ?? data['error'];
      if (msg is String && msg.isNotEmpty) {
        return ApiException(
          sanitizeServerMessage(msg, statusCode),
          statusCode: statusCode,
        );
      }
    }

    switch (error.type) {
      case DioExceptionType.connectionTimeout:
        return ApiException(
          'Connection timed out. Check your network.',
          statusCode: statusCode, timedOut: true,
        );
      case DioExceptionType.sendTimeout:
        return ApiException(
          'Request timed out while sending.',
          statusCode: statusCode, timedOut: true,
        );
      case DioExceptionType.receiveTimeout:
        return ApiException(
          'Response timed out. Please retry.',
          statusCode: statusCode, timedOut: true,
        );
      case DioExceptionType.badResponse:
        return ApiException(statusMessage(statusCode), statusCode: statusCode);
      case DioExceptionType.cancel:
        return ApiException('Request cancelled.', statusCode: statusCode);
      case DioExceptionType.badCertificate:
        return ApiException(
          'Certificate validation failed.',
          statusCode: statusCode,
        );
      case DioExceptionType.connectionError:
        return ApiException(
          'Network connection failed.',
          statusCode: statusCode,
        );
      case DioExceptionType.unknown:
        return ApiException('Request failed. Please try again.', statusCode: statusCode);
    }
  }

  @override
  String toString() => message;
}
