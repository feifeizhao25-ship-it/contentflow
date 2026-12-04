import 'package:flutter/material.dart';

/// Renders model-generated Markdown as formatted text so users no longer see raw "# heading" or "**bold**" markers (P0-14).
///
/// Supports the subset that generated content commonly uses: headings (# to ######), bullet/numbered lists, quotes, rules, code blocks,
/// and inline **bold**, *italic*/_italic_, `code`, [text](link) (text only). No third-party package.
class MarkdownText extends StatelessWidget {
  const MarkdownText(this.source, {super.key, this.style});

  final String source;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) {
    final base = style ?? DefaultTextStyle.of(context).style;
    final blocks = <Widget>[];
    var inCode = false;
    final code = <String>[];
    for (final raw in source.replaceAll('\r\n', '\n').split('\n')) {
      final line = raw.trimRight();
      if (line.trimLeft().startsWith('```')) {
        if (inCode) {
          blocks.add(_codeBlock(context, code.join('\n'), base));
          code.clear();
        }
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        code.add(raw);
        continue;
      }
      final trimmed = line.trimLeft();
      if (trimmed.isEmpty) {
        blocks.add(const SizedBox(height: 8));
        continue;
      }
      final heading = RegExp(r'^(#{1,6})\s+(.*)$').firstMatch(trimmed);
      if (heading != null) {
        final level = heading.group(1)!.length;
        final size = (base.fontSize ?? 15) + (level <= 2 ? 3 : (level == 3 ? 1.5 : 0.5));
        blocks.add(Padding(
          padding: const EdgeInsets.only(top: 4, bottom: 2),
          child: Text.rich(
            TextSpan(children: inlineSpans(heading.group(2)!, base)),
            style: base.copyWith(fontSize: size, fontWeight: FontWeight.w700),
          ),
        ));
        continue;
      }
      if (RegExp(r'^(-{3,}|\*{3,}|_{3,})$').hasMatch(trimmed)) {
        blocks.add(const Divider(height: 16));
        continue;
      }
      final bullet = RegExp(r'^[-*+]\s+(.*)$').firstMatch(trimmed);
      final ordered = RegExp(r'^(\d{1,3})[.)]\s+(.*)$').firstMatch(trimmed);
      if (bullet != null || ordered != null) {
        final marker = bullet != null ? '•' : '${ordered!.group(1)}.';
        final body = bullet != null ? bullet.group(1)! : ordered!.group(2)!;
        blocks.add(Padding(
          padding: const EdgeInsets.only(bottom: 2),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 22, child: Text(marker, style: base)),
            Expanded(child: Text.rich(TextSpan(children: inlineSpans(body, base)), style: base)),
          ]),
        ));
        continue;
      }
      final quote = RegExp(r'^>\s?(.*)$').firstMatch(trimmed);
      if (quote != null) {
        blocks.add(Container(
          padding: const EdgeInsets.only(left: 10),
          margin: const EdgeInsets.symmetric(vertical: 2),
          decoration: BoxDecoration(
            border: Border(left: BorderSide(color: Theme.of(context).dividerColor, width: 3)),
          ),
          child: Text.rich(TextSpan(children: inlineSpans(quote.group(1)!, base)),
              style: base.copyWith(fontStyle: FontStyle.italic)),
        ));
        continue;
      }
      blocks.add(Text.rich(TextSpan(children: inlineSpans(trimmed, base)), style: base));
    }
    if (inCode && code.isNotEmpty) {
      blocks.add(_codeBlock(context, code.join('\n'), base));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: blocks);
  }

  Widget _codeBlock(BuildContext context, String text, TextStyle base) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(8),
      margin: const EdgeInsets.symmetric(vertical: 4),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(text, style: base.copyWith(fontFamily: 'monospace')),
    );
  }
}

final _inline = RegExp(r'\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\([^)]*\)|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?!\w)|(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])');

/// Converts inline markers into styles; the marker characters themselves are not shown.
List<InlineSpan> inlineSpans(String text, TextStyle base) {
  final spans = <InlineSpan>[];
  var last = 0;
  for (final m in _inline.allMatches(text)) {
    if (m.start > last) spans.add(TextSpan(text: text.substring(last, m.start)));
    if (m.group(1) != null || m.group(2) != null) {
      spans.add(TextSpan(text: m.group(1) ?? m.group(2), style: const TextStyle(fontWeight: FontWeight.w700)));
    } else if (m.group(3) != null) {
      spans.add(TextSpan(text: m.group(3), style: const TextStyle(fontFamily: 'monospace')));
    } else if (m.group(4) != null) {
      spans.add(TextSpan(text: m.group(4)));
    } else {
      spans.add(TextSpan(text: m.group(5) ?? m.group(6), style: const TextStyle(fontStyle: FontStyle.italic)));
    }
    last = m.end;
  }
  if (last < text.length) spans.add(TextSpan(text: text.substring(last)));
  return spans;
}

/// Plain text for read-aloud and copy: strips Markdown markers, keeps words and line breaks.
String plainFromMarkdown(String source) {
  final out = <String>[];
  for (final raw in source.replaceAll('\r\n', '\n').split('\n')) {
    var line = raw.trimRight();
    final t = line.trimLeft();
    if (t.startsWith('```') || RegExp(r'^(-{3,}|\*{3,}|_{3,})$').hasMatch(t)) continue;
    line = t
        .replaceFirst(RegExp(r'^#{1,6}\s+'), '')
        .replaceFirst(RegExp(r'^[-*+]\s+'), '')
        .replaceFirst(RegExp(r'^>\s?'), '');
    line = line.replaceAllMapped(_inline, (m) =>
        m.group(1) ?? m.group(2) ?? m.group(3) ?? m.group(4) ?? m.group(5) ?? m.group(6) ?? '');
    out.add(line);
  }
  return out.join('\n').trim();
}
