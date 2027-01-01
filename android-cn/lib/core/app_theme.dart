import 'package:flutter/material.dart';

class AppTheme {
  static const _seed = Color(0xFF4F46E5);
  static const textPrimary = Color(0xFF18181B);
  static const textSecondary = Color(0xFF52525B);
  static const textWeak = Color(0xFF6B6B76);

  static TextTheme _textTheme(Brightness brightness) {
    final primary = brightness == Brightness.dark ? Colors.white : textPrimary;
    final secondary = brightness == Brightness.dark ? const Color(0xFFD4D4D8) : textSecondary;
    return TextTheme(
      displaySmall: TextStyle(fontSize: 30, fontWeight: FontWeight.w700, height: 38 / 30, color: primary, letterSpacing: 0),
      headlineMedium: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, height: 32 / 24, color: primary, letterSpacing: 0),
      titleMedium: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, height: 26 / 17, color: primary, letterSpacing: 0),
      bodyLarge: TextStyle(fontSize: 15, fontWeight: FontWeight.w400, height: 25 / 15, color: primary, letterSpacing: 0),
      bodyMedium: TextStyle(fontSize: 15, fontWeight: FontWeight.w400, height: 25 / 15, color: secondary, letterSpacing: 0),
      bodySmall: TextStyle(fontSize: 12, fontWeight: FontWeight.w400, height: 18 / 12, color: textWeak, letterSpacing: 0),
      labelLarge: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, height: 18 / 12, color: secondary, letterSpacing: 0),
    );
  }

  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(seedColor: _seed, brightness: Brightness.light);
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: const Color(0xFFF4F5FB),
      textTheme: _textTheme(Brightness.light),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Color(0xFFECECF3)),
        ),
      ),
    );
  }

  static ThemeData dark() {
    final scheme = ColorScheme.fromSeed(seedColor: _seed, brightness: Brightness.dark);
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: scheme.surface,
      textTheme: _textTheme(Brightness.dark),
    );
  }
}

class AppColors {
  static Color card(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    if (scheme.brightness == Brightness.dark) {
      return Color.alphaBlend(const Color(0x14FFFFFF), scheme.surface);
    }
    return Colors.white;
  }

  static Color inset(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    if (scheme.brightness == Brightness.dark) {
      return Color.alphaBlend(const Color(0x0AFFFFFF), scheme.surface);
    }
    return const Color(0xFFF8F8FC);
  }

  static Color muted(BuildContext context) => AppTheme.textSecondary;

  static Color weak(BuildContext context) => AppTheme.textWeak;

  static Color page(BuildContext context) => Theme.of(context).scaffoldBackgroundColor;
}

/// 大屏把内容收成一列，避免 iPad 上文字漂在空白中间。
class PageFrame extends StatelessWidget {
  const PageFrame({super.key, required this.child, this.maxWidth = 880});

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}
