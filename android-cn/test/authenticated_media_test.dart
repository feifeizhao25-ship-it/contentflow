import 'package:contentflow_cn/core/authenticated_media.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('相对素材地址补成 API 域名，并识别需要登录头的文件路径', () {
    expect(
      resolveMediaUrl('/api/v1/materials/file/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png', apiBaseUrl: 'https://app.example.cn/api/v1'),
      'https://app.example.cn/api/v1/materials/file/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png',
    );
    expect(materialUrlNeedsAuth('https://app.example.cn/api/v1/materials/file/a.png'), isTrue);
    expect(materialUrlNeedsAuth('https://cdn.example.cn/a.png'), isFalse);
    expect(
      resolveMediaUrl('/api/v1/ai/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png', apiBaseUrl: 'https://app.example.cn/api/v1'),
      'https://app.example.cn/api/v1/ai/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png',
    );
    expect(materialUrlNeedsAuth('https://app.example.cn/api/v1/ai/media/a.png'), isTrue);
    expect(materialUrlNeedsAuth('/api/v1/video/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.mp4'), isTrue);
  });
}
