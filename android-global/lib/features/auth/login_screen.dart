import 'package:flutter/material.dart';
import '../../core/app_theme.dart';
import '../../core/illustrated_gl.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/providers.dart';
import 'dart:io';
import 'package:dio/dio.dart';
import '../../data/api_exception.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _tenantController = TextEditingController();
  bool _loading = false;
  bool _showTeamCode = false;
  String? _error;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _tenantController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final email = _emailController.text.trim();
      final password = _passwordController.text.trim();
      if (email.isEmpty || password.isEmpty) {
        setState(() {
          _error = 'Email and password are required';
          _loading = false;
        });
        return;
      }

      await ref
          .read(apiClientProvider)
          .login(
            email: email,
            password: password,
            tenantSlug: _tenantController.text.trim(),
          );

      if (!mounted) return;
      ref.invalidate(authStateProvider);
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Signed in successfully')));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = _loginErrorMessage(e);
      });
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
        });
      }
    }
  }

    String _loginErrorMessage(Object error) {
          if (error is ApiException) {
                  final message = error.message.trim();
                  if (message.isNotEmpty) return message;
                  return 'Login failed. Please try again.';
          }
          if (error is SocketException) {
                  return 'Network error. Check your connection and try again.';
          }
          if (error is DioException) {
                  if (error.error is SocketException) {
                            return 'Network error. Check your connection and try again.';
                  }
                  if (error.type == DioExceptionType.connectionError || error.type == DioExceptionType.connectionTimeout || error.type == DioExceptionType.sendTimeout || error.type == DioExceptionType.receiveTimeout) {
                            return 'Network error. Check your connection and try again.';
                  }
          }
          return 'Login failed. Please try again.';
    }
  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).shortestSide >= 600;
    return Scaffold(
      backgroundColor: AppColors.page(context),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              key: const ValueKey('login-card'),
              constraints: const BoxConstraints(maxWidth: 440),
              // iPad / wide screens: the form sits in one centred card instead of stretching across the page.
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: wide ? AppColors.card(context) : null,
                  borderRadius: BorderRadius.circular(16),
                  border: wide
                      ? Border.all(
                          color: Theme.of(context).colorScheme.outlineVariant,
                        )
                      : null,
                ),
                child: Padding(
                  padding: EdgeInsets.all(wide ? 32 : 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const GlHeroBanner(
                        asset: 'assets/images/cfg_login_hero.webp',
                        title: 'ContentFlow',
                        subtitle:
                            'One topic in, a ready-to-post content pack out.',
                      ),
                      const SizedBox(height: 20),
                      const Text(
                        'Welcome back',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'Sign in to continue',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.grey),
                      ),
                      const SizedBox(height: 24),
                      TextField(
                        controller: _emailController,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                          labelText: 'Email',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _passwordController,
                        obscureText: true,
                        decoration: const InputDecoration(
                          labelText: 'Password',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 16),
                      // Retest N08: a "Workspace slug" box means nothing to an individual creator. Collapsed by default;
                      // only people who joined a team need to open it.
                      if (!_showTeamCode)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            key: const ValueKey('show-team-code'),
                            onPressed: () =>
                                setState(() => _showTeamCode = true),
                            child: const Text(
                              'I joined a team and have a team code',
                            ),
                          ),
                        )
                      else
                        TextField(
                          key: const ValueKey('team-code-field'),
                          controller: _tenantController,
                          decoration: const InputDecoration(
                            labelText: 'Team code',
                            helperText:
                                'The code your team admin sent you. Not needed for personal use.',
                            helperMaxLines: 2,
                            border: OutlineInputBorder(),
                          ),
                        ),
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Text(
                          _error!,
                          style: const TextStyle(color: Colors.red),
                          textAlign: TextAlign.center,
                        ),
                      ],
                      const SizedBox(height: 24),
                      SizedBox(
                        height: 48,
                        child: ElevatedButton(
                          onPressed: _loading ? null : _handleLogin,
                          child: _loading
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : const Text('Sign in'),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
