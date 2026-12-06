import 'package:flutter/material.dart';

/// International palette. Not the domestic indigo app.
class GlobalPalette {
  static const ink = Color(0xFF071310);
  static const mint = Color(0xFF70E1BB);
  static const paper = Color(0xFFF3EFE4);
  static const line = Color(0xFF26413C);
}

class AppTheme {
  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: GlobalPalette.mint,
      brightness: Brightness.light,
      primary: const Color(0xFF0E6B52),
      surface: GlobalPalette.paper,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: GlobalPalette.paper,
    );
  }

  static ThemeData dark() {
    final scheme = ColorScheme.fromSeed(
      seedColor: GlobalPalette.mint,
      brightness: Brightness.dark,
      primary: GlobalPalette.mint,
      surface: GlobalPalette.ink,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: GlobalPalette.ink,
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

  static Color muted(BuildContext context) => Theme.of(context).colorScheme.onSurfaceVariant;

  static Color page(BuildContext context) => Theme.of(context).scaffoldBackgroundColor;
}

/// Wide screens collapse content into a single column so text does not drift into empty space on iPad.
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
