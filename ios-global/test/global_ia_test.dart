import 'package:contentflow_global/core/app_theme.dart';
import 'package:contentflow_global/core/global_nav.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('international palette is not the domestic indigo theme', () {
    expect(GlobalPalette.ink, const Color(0xFF071310));
    expect(GlobalPalette.mint, const Color(0xFF70E1BB));
    expect(AppTheme.light().scaffoldBackgroundColor, GlobalPalette.paper);
    expect(AppTheme.light().colorScheme.primary, isNot(const Color(0xFF6366F1)));
    expect(AppTheme.dark().scaffoldBackgroundColor, GlobalPalette.ink);
  });

  test('navigation is Brief Draft Shelf Signal Desk, not a translation of the China tabs', () {
    expect(kGlobalNav.map((item) => item.label).toList(), ['Brief', 'Draft', 'Shelf', 'Signal', 'Desk']);
    expect(kGlobalNav.map((item) => item.label), isNot(contains('Today')));
    expect(kGlobalNav.map((item) => item.label), isNot(contains('Create')));
    expect(kGlobalNav.map((item) => item.label).join(), isNot(contains('今日')));
  });
}
