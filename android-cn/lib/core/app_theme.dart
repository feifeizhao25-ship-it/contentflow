import 'package:flutter/material.dart';

/// 多端燕设计令牌。主色深靛蓝，页面极浅暖灰，三层灰阶保证可读。
class AppTheme {
  static const brand = Color(0xFF4F46E5);
  static const pageBg = Color(0xFFF6F7FB);
  static const cardBg = Color(0xFFFFFFFF);
  static const cardBorder = Color(0xFFECECF3);
  static const vipNight = Color(0xFF1E1B4B);
  static const vipGold = Color(0xFFD4AF6A);
  static const textPrimary = Color(0xFF18181B);
  static const textSecondary = Color(0xFF52525B);
  static const textWeak = Color(0xFF6B6B76);
  static const amberSoft = Color(0xFFFFF7ED);
  static const amberInk = Color(0xFF9A3412);

  static const _seed = brand;

  static TextTheme _textTheme(Brightness brightness) {
    final primary = brightness == Brightness.dark ? Colors.white : textPrimary;
    final secondary = brightness == Brightness.dark ? const Color(0xFFD4D4D8) : textSecondary;
    const tabular = [FontFeature.tabularFigures()];
    return TextTheme(
      displaySmall: TextStyle(fontSize: 28, fontWeight: FontWeight.w700, height: 36 / 28, color: primary, letterSpacing: 0, fontFeatures: tabular),
      headlineMedium: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, height: 28 / 20, color: primary, letterSpacing: 0),
      titleMedium: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, height: 22 / 15, color: primary, letterSpacing: 0),
      bodyLarge: TextStyle(fontSize: 15, fontWeight: FontWeight.w400, height: 24 / 15, color: primary, letterSpacing: 0),
      bodyMedium: TextStyle(fontSize: 13, fontWeight: FontWeight.w400, height: 20 / 13, color: secondary, letterSpacing: 0),
      bodySmall: TextStyle(fontSize: 12, fontWeight: FontWeight.w400, height: 18 / 12, color: textWeak, letterSpacing: 0),
      labelLarge: TextStyle(fontSize: 11, fontWeight: FontWeight.w500, height: 16 / 11, color: secondary, letterSpacing: 0),
    );
  }

  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(seedColor: _seed, brightness: Brightness.light, primary: brand);
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: pageBg,
      fontFamily: 'Noto Sans SC', // zh-gate:allow 字体族名，不作为界面文案
      textTheme: _textTheme(Brightness.light),
      cardTheme: CardThemeData(
        color: cardBg,
        elevation: 0,
        shadowColor: const Color(0x1418181B),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: cardBorder),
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
    return AppTheme.cardBg;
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
