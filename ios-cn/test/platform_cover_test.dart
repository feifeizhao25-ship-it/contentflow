import 'dart:convert';

import 'package:contentflow_cn/features/create/platform_cover.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('embedded jpeg in svg is decoded for thumbnail rendering', () {
    const jpeg = '/9j/2Q==';
    final svg = '<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/jpeg;base64,$jpeg" width="10" height="10"/></svg>';
    final bytes = embeddedRasterBytes(svg);
    expect(bytes, isNotNull);
    expect(bytes, base64Decode(jpeg));
  });

  test('plain svg without embedded raster stays empty', () {
    expect(embeddedRasterBytes('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'), isNull);
  });
}
