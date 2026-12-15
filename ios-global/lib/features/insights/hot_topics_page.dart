import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers.dart';
import '../../data/api_exception.dart';

const String kHotMissing = 'No hot-topic source is connected. This list stays empty. Nothing is invented.';

class HotTopicRow {
  final String topic;
  final String source;
  const HotTopicRow(this.topic, this.source);
}

class HotListView {
  final bool available;
  final String message;
  final List<HotTopicRow> topics;
  const HotListView({required this.available, required this.message, required this.topics});

  factory HotListView.parse(Map<String, dynamic> json) {
    final raw = json['topics'];
    final topics = <HotTopicRow>[];
    if (raw is List) {
      for (final item in raw) {
        if (item is! Map) continue;
        final topic = '${item['topic'] ?? ''}'.trim();
        if (topic.isEmpty) continue;
        topics.add(HotTopicRow(topic, '${item['source'] ?? ''}'.trim()));
      }
    }
    final message = json['message'] is String && (json['message'] as String).trim().isNotEmpty
        ? (json['message'] as String).trim()
        : kHotMissing;
    return HotListView(available: json['available'] == true && topics.isNotEmpty, message: message, topics: topics);
  }
}

class HotTopicsPage extends ConsumerStatefulWidget {
  const HotTopicsPage({super.key});

  @override
  ConsumerState<HotTopicsPage> createState() => _HotTopicsPageState();
}

class _HotTopicsPageState extends ConsumerState<HotTopicsPage> {
  HotListView? _view;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final payload = await ref.read(apiClientProvider).getHotList();
      if (!mounted) return;
      setState(() {
        _view = HotListView.parse(payload);
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error is ApiException ? error.message : kHotMissing;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final view = _view;
    return Scaffold(
      appBar: AppBar(title: const Text('Topics')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : view == null
                ? Text(_error ?? kHotMissing, key: const ValueKey('hot-empty'))
                : view.topics.isEmpty
                    ? Text(view.message, key: const ValueKey('hot-empty'))
                    : ListView(
                        children: [
                          for (final topic in view.topics)
                            ListTile(
                              title: Text(topic.topic),
                              subtitle: topic.source.isEmpty ? null : Text(topic.source),
                            ),
                        ],
                      ),
      ),
    );
  }
}
