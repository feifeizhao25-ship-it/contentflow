import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers.dart';
import '../../data/api_exception.dart';
import 'account_slots.dart';

class PlatformAuthPage extends ConsumerStatefulWidget {
  const PlatformAuthPage({super.key});

  @override
  ConsumerState<PlatformAuthPage> createState() => _PlatformAuthPageState();
}

class _PlatformAuthPageState extends ConsumerState<PlatformAuthPage> {
  List<PlatformAuthRow>? _rows;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final raw = await ref.read(apiClientProvider).listPlatformAccounts();
      if (!mounted) return;
      setState(() {
        _rows = raw.map(PlatformAuthRow.fromJson).toList();
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _rows = null;
        _loading = false;
        _error = error is ApiException ? error.message : '暂时无法读取平台授权';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('平台授权')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _rows == null
                ? Text(_error ?? '暂时无法读取平台授权', key: const ValueKey('auth-empty'))
                : PlatformAuthList(rows: _rows!),
      ),
    );
  }
}
