import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_cn/core/error_text.dart';
import 'package:contentflow_cn/data/api_exception.dart';
import 'package:contentflow_cn/config/cn_config.dart';

void main() {
  test('原始异常不上屏：英文异常一律换成中文兜底', () {
    expect(friendlyError(Exception('DioException [connection error]')), '加载失败，请稍后重试');
    expect(friendlyError(StateError('Bad state'), fallback: '上传失败，请稍后重试'), '上传失败，请稍后重试');
    expect(friendlyError(ApiException('Internal server error', statusCode: 500)), '加载失败，请稍后重试');
  });

  test('后端给的中文提示原样显示；401 提示重新登录', () {
    expect(friendlyError(ApiException('本月 AI 额度已用完', statusCode: 429)), '本月 AI 额度已用完');
    expect(friendlyError(ApiException('Unauthorized', statusCode: 401)), '登录已失效，请重新登录');
    expect(friendlyError(ApiException('密码不正确', statusCode: 401)), '密码不正确');
  });

  test('高危合规拦截展示中文原因，不露出错误码', () {
    const blocked = '该主题涉及违法违规内容，未送去生成，也没有扣减额度。请修改主题后再试。这不是法律意见。';
    final req = RequestOptions(path: '/ai/generate/article');
    final error = ApiException.fromDio(DioException(
      requestOptions: req,
      type: DioExceptionType.badResponse,
      response: Response(requestOptions: req, statusCode: 400, data: {
        'success': false,
        'error': {'code': 'CONTENT_COMPLIANCE_BLOCKED', 'message': blocked},
      }),
    ));
    expect(friendlyError(error), blocked);
    expect(friendlyError(error).contains('CONTENT_COMPLIANCE_BLOCKED'), isFalse);
  });

  test('隐私政策 / 用户协议走正式站点，不跟 API 测试地址', () {
    expect(AppConfig.deriveWebBaseUrl('', 'https://temporary-tunnel.example/api/v1'), 'https://www.fenfaxia.com');
    expect(AppConfig.deriveWebBaseUrl('https://www.example.cn/', 'https://api.example.cn/api/v1'), 'https://www.example.cn');
    expect(AppConfig.privacyUrl, 'https://www.fenfaxia.com/privacy');
    expect(AppConfig.termsUrl, 'https://www.fenfaxia.com/terms');
  });
}
