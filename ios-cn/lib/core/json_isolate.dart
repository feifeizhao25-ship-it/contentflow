import 'dart:convert';

import 'package:flutter/foundation.dart';

/// 重 JSON 解析放到后台 isolate，避免卡住首屏。
Future<dynamic> parseJsonOffUi(String raw) {
  if (raw.length < 2048) {
    return Future<dynamic>.value(jsonDecode(raw));
  }
  return compute(_decodeJson, raw);
}

dynamic _decodeJson(String raw) => jsonDecode(raw);

Future<List<Map<String, dynamic>>> parseJsonMapList(String raw) async {
  final decoded = await parseJsonOffUi(raw);
  if (decoded is! List) return const [];
  return decoded.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
}
