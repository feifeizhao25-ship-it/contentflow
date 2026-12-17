import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../config/cn_config.dart';
import '../../core/error_text.dart';
import '../../core/providers.dart';
import 'china_mobile.dart';
import 'sms_resend_countdown.dart';

enum _RegisterMode { phone, email }

/// 登录页里的注册。手机号走短信注册，邮箱走 `/auth/register`。注册成功后写入登录令牌。
class RegisterPanel extends ConsumerStatefulWidget {
  const RegisterPanel({
    super.key,
    this.initialPhone = '',
    required this.onClose,
    required this.onRegistered,
  });

  final String initialPhone;
  final VoidCallback onClose;
  final VoidCallback onRegistered;

  @override
  ConsumerState<RegisterPanel> createState() => _RegisterPanelState();
}

class _RegisterPanelState extends ConsumerState<RegisterPanel> {
  late final TextEditingController _phoneController;
  final _codeController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _cooldown = SmsResendCountdown();

  _RegisterMode _mode = _RegisterMode.phone;
  bool _agreed = false;
  bool _adult = false;
  bool _loading = false;
  bool _sendingCode = false;
  String? _error;
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _phoneController = TextEditingController(text: widget.initialPhone);
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _phoneController.dispose();
    _codeController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _armTicker() {
    _ticker?.cancel();
    if (!_cooldown.coolingDown) {
      _ticker = null;
      return;
    }
    _ticker = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      setState(() {
        if (!_cooldown.tick()) {
          timer.cancel();
          _ticker = null;
        }
      });
    });
  }

  bool _consentsOk() {
    if (!_agreed) {
      setState(() => _error = '请先阅读并同意用户协议和隐私政策');
      return false;
    }
    if (!_adult) {
      setState(() => _error = '请确认您已年满 18 周岁');
      return false;
    }
    return true;
  }

  Future<void> _sendCode() async {
    if (_sendingCode || _loading || _cooldown.coolingDown) return;
    final phone = normalizeChinaMobile(_phoneController.text);
    if (phone == null) {
      setState(() => _error = kChinaMobileError);
      return;
    }
    setState(() {
      _sendingCode = true;
      _error = null;
    });
    try {
      final ticket = await ref
          .read(apiClientProvider)
          .sendRegisterSmsCode(phone: phone);
      if (!mounted) return;
      _cooldown.start(resolveResendSeconds(ticket.resendAfterSeconds));
      _armTicker();
      setState(() {});
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('验证码已发送，请注意查收短信')));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = friendlyError(e, fallback: '验证码发送失败，请稍后重试'));
    } finally {
      if (mounted) setState(() => _sendingCode = false);
    }
  }

  Future<void> _submitPhone() async {
    final phone = normalizeChinaMobile(_phoneController.text);
    if (phone == null) {
      setState(() => _error = kChinaMobileError);
      return;
    }
    final code = _codeController.text.trim();
    if (!isSixDigitCode(code)) {
      setState(() => _error = kSmsCodeError);
      return;
    }
    if (!_consentsOk()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref
          .read(apiClientProvider)
          .registerWithPhone(
            phone: phone,
            code: code,
            agreedToTerms: true,
            confirmedAge16: true,
          );
      if (!mounted) return;
      widget.onRegistered();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = friendlyError(e, fallback: '注册失败，请稍后重试'));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submitEmail() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text;
    if (!email.contains('@') || email.startsWith('@') || email.endsWith('@')) {
      setState(() => _error = '请输入有效的邮箱地址');
      return;
    }
    if (password.length < 6 || password.length > 20) {
      setState(() => _error = '密码需要 6 到 20 个字符');
      return;
    }
    if (!_consentsOk()) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref
          .read(apiClientProvider)
          .registerWithEmail(
            email: email,
            password: password,
            agreedToTerms: true,
            confirmedAge16: true,
          );
      if (!mounted) return;
      widget.onRegistered();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = friendlyError(e, fallback: '注册失败，请稍后重试'));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = _loading || _sendingCode;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '注册新账号',
          key: const ValueKey('register-title'),
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.bold,
            color: Theme.of(context).colorScheme.onSurface,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          _mode == _RegisterMode.phone
              ? '使用手机号注册，验证通过后直接登录'
              : '使用邮箱和密码注册，完成后直接登录',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 16),
        Wrap(
          alignment: WrapAlignment.center,
          spacing: 8,
          children: [
            ChoiceChip(
              key: const ValueKey('register-mode-phone'),
              label: const Text('手机号注册'),
              selected: _mode == _RegisterMode.phone,
              onSelected: busy
                  ? null
                  : (_) => setState(() {
                      _mode = _RegisterMode.phone;
                      _error = null;
                    }),
            ),
            ChoiceChip(
              key: const ValueKey('register-mode-email'),
              label: const Text('邮箱注册'),
              selected: _mode == _RegisterMode.email,
              onSelected: busy
                  ? null
                  : (_) => setState(() {
                      _mode = _RegisterMode.email;
                      _error = null;
                    }),
            ),
          ],
        ),
        const SizedBox(height: 16),
        if (_mode == _RegisterMode.phone)
          ..._phoneFields()
        else
          ..._emailFields(),
        CheckboxListTile(
          key: const ValueKey('register-agree'),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: _agreed,
          onChanged: busy
              ? null
              : (value) => setState(() => _agreed = value ?? false),
          title: const Text('我已阅读并同意《用户协议》和《隐私政策》'),
        ),
        Padding(
          padding: const EdgeInsets.only(left: 16, bottom: 4),
          child: Text(
            '用户协议 ${AppConfig.termsUrl}\n隐私政策 ${AppConfig.privacyUrl}',
            key: const ValueKey('register-policy-links'),
            style: TextStyle(
              fontSize: 12,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
        ),
        CheckboxListTile(
          key: const ValueKey('register-age'),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: _adult,
          onChanged: busy
              ? null
              : (value) => setState(() => _adult = value ?? false),
          title: const Text('我已年满 18 周岁'),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          Text(
            _error!,
            key: const ValueKey('register-error'),
            textAlign: TextAlign.center,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ],
        const SizedBox(height: 12),
        FilledButton(
          key: const ValueKey('register-submit'),
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          onPressed: _loading
              ? null
              : () => _mode == _RegisterMode.phone
                    ? _submitPhone()
                    : _submitEmail(),
          child: _loading
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('注册并登录'),
        ),
        TextButton(
          key: const ValueKey('register-back'),
          onPressed: busy ? null : widget.onClose,
          child: const Text('返回登录'),
        ),
      ],
    );
  }

  List<Widget> _phoneFields() {
    final sendDisabled = _sendingCode || _loading || _cooldown.coolingDown;
    return [
      TextField(
        key: const ValueKey('register-phone'),
        controller: _phoneController,
        keyboardType: TextInputType.phone,
        decoration: const InputDecoration(
          labelText: '手机号',
          helperText: '11 位中国大陆手机号',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 12),
      TextField(
        key: const ValueKey('register-code'),
        controller: _codeController,
        keyboardType: TextInputType.number,
        inputFormatters: [
          FilteringTextInputFormatter.digitsOnly,
          LengthLimitingTextInputFormatter(6),
        ],
        decoration: const InputDecoration(
          labelText: '验证码',
          helperText: '6 位数字验证码',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 8),
      OutlinedButton(
        key: const ValueKey('register-send-code'),
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
        onPressed: sendDisabled ? null : _sendCode,
        child: Text(_sendingCode ? '发送中' : _cooldown.buttonLabel),
      ),
      const SizedBox(height: 8),
    ];
  }

  List<Widget> _emailFields() {
    return [
      TextField(
        key: const ValueKey('register-email'),
        controller: _emailController,
        keyboardType: TextInputType.emailAddress,
        decoration: const InputDecoration(
          labelText: '邮箱',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 12),
      TextField(
        key: const ValueKey('register-password'),
        controller: _passwordController,
        obscureText: true,
        decoration: const InputDecoration(
          labelText: '密码',
          helperText: '6 到 20 个字符',
          border: OutlineInputBorder(),
        ),
      ),
    ];
  }
}
