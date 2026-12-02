import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('正式包清单包含网络权限，不能只写在调试清单里', () {
    final release = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
    final debug = File('android/app/src/debug/AndroidManifest.xml').readAsStringSync();
    expect(release, contains('android.permission.INTERNET'));
    expect(debug, contains('android.permission.INTERNET'));
  });
}
