import 'package:contentflow_cn/core/providers.dart';
import 'package:contentflow_cn/data/api_client.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/data/models.dart';
import 'package:contentflow_cn/data/subscription_status.dart';
import 'package:contentflow_cn/data/token_storage.dart';
import 'package:contentflow_cn/features/account/plan_usage_screen.dart';
import 'package:contentflow_cn/features/create/platform_options.dart';
import 'package:contentflow_cn/features/voice/voice.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _MemTokenStorage extends TokenStorage {
  String? _token;
  _MemTokenStorage(this._token);
  bool cleared = false;

  @override
  Future<String?> readToken() async => _token;

  @override
  Future<void> writeToken(String token) async {
    _token = token;
  }

  @override
  Future<void> clearToken() async {
    _token = null;
    cleared = true;
  }
}

class _ExpiredAuthApi extends ApiClient {
  _ExpiredAuthApi(super.storage) : super(baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<User> getUser() async {
    throw ApiException('请先登录', statusCode: 401);
  }
}

class _ValidAuthApi extends ApiClient {
  _ValidAuthApi(super.storage) : super(baseUrl: 'https://test.invalid/api/v1');

  @override
  Future<User> getUser() async => User.fromJson({
        'id': 'u1',
        'email': 'a@example.com',
        'name': '测试用户',
        'plan': 'free',
        'role': 'owner',
      });
}

void main() {
  test('P1: 冷启动检测到过期 Token（401）自动清理本地令牌并返回未登录', () async {
    final storage = _MemTokenStorage('expired-jwt');
    final container = ProviderContainer(
      overrides: [
        tokenStorageProvider.overrideWithValue(storage),
        apiClientProvider.overrideWithValue(_ExpiredAuthApi(storage)),
      ],
    );
    addTearDown(container.dispose);

    final authed = await container.read(authStateProvider.future);
    expect(authed, isFalse);
    expect(storage.cleared, isTrue);
    expect(await storage.readToken(), isNull);
  });

  test('P1: 冷启动有效 Token 校验通过后返回已登录', () async {
    final storage = _MemTokenStorage('valid-jwt');
    final container = ProviderContainer(
      overrides: [
        tokenStorageProvider.overrideWithValue(storage),
        apiClientProvider.overrideWithValue(_ValidAuthApi(storage)),
      ],
    );
    addTearDown(container.dispose);

    final authed = await container.read(authStateProvider.future);
    expect(authed, isTrue);
    expect(storage.cleared, isFalse);
  });

  testWidgets('P2: 创作页目标平台选择使用 Wrap 换行排布，避免右侧胶囊裁切', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PlatformPicker(
            selected: const {'xhs', 'douyin'},
            onChanged: (_) {},
          ),
        ),
      ),
    );
    expect(find.byType(Wrap), findsOneWidget);
    expect(find.byType(FilterChip), findsNWidgets(kPlatforms.length));
  });

  testWidgets('P3: 免费版用户点击朗读按钮时弹出中文升级提示，不再静默无反应', (tester) async {
    final freeStatus = SubscriptionStatus.fromJson({
      'plan': 'free',
      'period': '2027-01',
      'quotaUnconfirmed': false,
      'aiTokens': {'used': 0, 'limit': 10000, 'remaining': 10000, 'reserved': 0, 'unlimited': false},
      'limits': {'max_accounts': 1, 'max_tts_chars_monthly': 0},
    });
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          subscriptionStatusProvider.overrideWith((_) async => freeStatus),
          billingPlansProvider.overrideWith((_) async => const []),
          upgradeQuotesProvider.overrideWith((_) async => const []),
        ],
        child: const MaterialApp(
          home: Scaffold(
            body: SpeakButton(
              text: '这是一段待朗读的测试脚本',
              copy: voiceCopyZh,
              controlKey: 'voice-speak-test',
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('voice-speak-test')));
    await tester.pumpAndSettle();
    expect(find.textContaining('当前版本暂不支持语音朗读，升级 VIP 即可使用'), findsOneWidget);
  });
}
