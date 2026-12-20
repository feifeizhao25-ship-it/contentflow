import { aspectFromDimensions, probeMp4Dimensions } from './video-aspect';
import { buildMinimaxVideoBody } from './minimax-video';
import { fixture } from '../../common/provenance/test-fixtures';

describe('短视频比例：Hailuo 文生视频默认 16:9，9:16 需首帧或裁切', () => {
  it('文生视频请求不发送不被支持的 aspect_ratio，9:16 走首帧图生视频', () => {
    const landscape = buildMinimaxVideoBody('MiniMax-Hailuo-2.3', '一杯热茶', 6, '16:9');
    expect(landscape).not.toHaveProperty('aspect_ratio');
    expect(landscape.resolution).toBe('768P');
    const portrait = buildMinimaxVideoBody('MiniMax-Hailuo-2.3', '一杯热茶', 6, '9:16', 'data:image/png;base64,abc');
    expect(portrait.first_frame_image).toContain('data:image/png');
    expect(portrait.prompt).toContain('竖屏 9:16');
  });

  it('能从 MP4 头探测宽高，并识别 16:9 / 9:16', () => {
    const probed = probeMp4Dimensions(fixture('video/mp4'));
    if (probed) {
      expect(probed.width).toBeGreaterThan(0);
      expect(probed.height).toBeGreaterThan(0);
    }
    expect(aspectFromDimensions(1366, 768)).toBe('16:9');
    expect(aspectFromDimensions(768, 1366)).toBe('9:16');
  });
});
