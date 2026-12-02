import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('the release manifest grants internet access', () {
    final release = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
    final debug = File('android/app/src/debug/AndroidManifest.xml').readAsStringSync();
    expect(release, contains('android.permission.INTERNET'));
    expect(debug, contains('android.permission.INTERNET'));
  });
}
