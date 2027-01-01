import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// 本地缓存优先：先读上次成功结果，再后台刷新。
class LocalCache {
  LocalCache(this._prefs);

  final SharedPreferences _prefs;

  static String keyFor(String name) => 'ddy.swr.$name';

  Map<String, dynamic>? readMap(String name) {
    final raw = _prefs.getString(keyFor(name));
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } catch (_) {
      return null;
    }
  }

  List<dynamic>? readList(String name) {
    final raw = _prefs.getString(keyFor(name));
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      return decoded is List ? decoded : null;
    } catch (_) {
      return null;
    }
  }

  Future<void> writeJson(String name, Object value) {
    return _prefs.setString(keyFor(name), jsonEncode(value));
  }
}
