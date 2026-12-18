import { POSTER_16X9_BASE64, POSTER_9X16_BASE64, STUB_MP4_BASE64 } from './video-stub-media';
import type { AspectRatio } from './video-rules';
import { VIDEO_AI_LABEL } from './video-catalog';

/** 同一输入得到同一封面和同一段可播放桩视频，不访问外网。 */
export function stubVideoAsset(aspect: AspectRatio): { posterUrl: string; videoUrl: string; aiGeneratedLabel: string; status: 'completed' } {
  const poster = aspect === '9:16' ? POSTER_9X16_BASE64 : POSTER_16X9_BASE64;
  return {
    status: 'completed',
    posterUrl: `data:image/png;base64,${poster}`,
    videoUrl: `data:video/mp4;base64,${STUB_MP4_BASE64}`,
    aiGeneratedLabel: VIDEO_AI_LABEL,
  };
}
