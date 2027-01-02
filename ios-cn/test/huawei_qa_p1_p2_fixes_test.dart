import 'dart:async';

import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/features/voice/voice.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeVoiceTransport implements VoiceTransport {
  final _ctrl = StreamController<Map<String, dynamic>>.broadcast();
  int startCount = 0;
  int stopCount = 0;

  @override
  Stream<Map<String, dynamic>> get events => _ctrl.stream;

  @override
  Future<void> listenStart(String locale) async {
    startCount++;
  }

  @override
  Future<void> listenStop() async {
    stopCount++;
  }

  @override
  Future<void> speak(String text, String locale) async {}

  @override
  Future<void> speakStop() async {}

  void close() => _ctrl.close();
}

void main() {
  testWidgets('P2-4 双语音按钮共享 VoiceController 时录音态互不干扰', (tester) async {
    final transport = _FakeVoiceTransport();
    addTearDown(transport.close);
    final voice = VoiceController(transport: transport);
    addTearDown(voice.dispose);

    final c1 = TextEditingController();
    final c2 = TextEditingController();
    addTearDown(c1.dispose);
    addTearDown(c2.dispose);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Row(
            children: [
              VoiceMicButton(controller: c1, copy: voiceCopyZh, voice: voice, controlKey: 'voice-mic-topic'),
              VoiceMicButton(controller: c2, copy: voiceCopyZh, voice: voice, controlKey: 'voice-mic-cover-title'),
            ],
          ),
        ),
      ),
    );

    // 初始两个都是麦克风图标
    expect(find.byIcon(Icons.mic_none_rounded), findsNWidgets(2));
    expect(find.byIcon(Icons.stop_rounded), findsNothing);

    // 点击第一个按钮：仅第一个变为停止图标，第二个保持麦克风图标
    await tester.tap(find.byKey(const ValueKey('voice-mic-topic')));
    await tester.pump();

    expect(
      find.descendant(of: find.byKey(const ValueKey('voice-mic-topic')), matching: find.byIcon(Icons.stop_rounded)),
      findsOneWidget,
    );
    expect(
      find.descendant(of: find.byKey(const ValueKey('voice-mic-cover-title')), matching: find.byIcon(Icons.mic_none_rounded)),
      findsOneWidget,
    );

    // 切换到第二个按钮：第一个恢复麦克风，第二个变为停止图标
    await tester.tap(find.byKey(const ValueKey('voice-mic-cover-title')));
    await tester.pump();

    expect(
      find.descendant(of: find.byKey(const ValueKey('voice-mic-topic')), matching: find.byIcon(Icons.mic_none_rounded)),
      findsOneWidget,
    );
    expect(
      find.descendant(of: find.byKey(const ValueKey('voice-mic-cover-title')), matching: find.byIcon(Icons.stop_rounded)),
      findsOneWidget,
    );
  });

  test('P2-7 普通免费个人账号隐藏开票审核入口，管理员与付费工作区所有者可见', () {
    final freeOwner = User(
      id: 'u1',
      name: '普通个人',
      plan: 'free',
      role: 'owner',
      apiUsage: 0,
      apiLimit: 100,
      storageUsage: 0,
      storageLimit: 100,
    );
    final proOwner = User(
      id: 'u2',
      name: '专业版所有者',
      plan: 'pro',
      role: 'owner',
      apiUsage: 0,
      apiLimit: 1000,
      storageUsage: 0,
      storageLimit: 500,
    );
    final admin = User(
      id: 'u3',
      name: '系统管理员',
      plan: 'free',
      role: 'admin',
      apiUsage: 0,
      apiLimit: 100,
      storageUsage: 0,
      storageLimit: 100,
    );
    expect(freeOwner.canReviewInvoices, isFalse);
    expect(proOwner.canReviewInvoices, isTrue);
    expect(admin.canReviewInvoices, isTrue);
  });
}
