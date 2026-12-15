// 诊断报告 P2-03a：手机端生成内容包时按开发文档一次要 10 个标题。
import 'dart:convert';
import 'dart:typed_data';

import 'package:contentflow_global/data/api_client.dart';
import 'package:contentflow_global/data/token_storage.dart';
import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

class _CaptureAdapter implements HttpClientAdapter {
  final bodies = <Map<String, dynamic>>[];

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final bytes = <int>[];
    if (requestStream != null) {
      await for (final chunk in requestStream) {
        bytes.addAll(chunk);
      }
    }
    bodies.add(
      Map<String, dynamic>.from(jsonDecode(utf8.decode(bytes)) as Map),
    );
    return ResponseBody.fromString(
      '{"error":"stop"}',
      500,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  FlutterSecureStorage.setMockInitialValues({});
  test('generateContentPack asks for 10 titles by default', () async {
    final adapter = _CaptureAdapter();
    final api = ApiClient(
      TokenStorage(),
      baseUrl: 'https://test.invalid/api/v1',
      httpClientAdapter: adapter,
    );
    try {
      await api.generateContentPack(topic: 'autumn latte');
    } catch (_) {
      // 500 只是为了截住请求
    }
    expect(adapter.bodies, hasLength(1));
    expect(adapter.bodies.single['count'], 10);
  });
}
