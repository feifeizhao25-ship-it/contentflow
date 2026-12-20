/**
 * MiniMax-Hailuo-2.3 文生视频没有 aspect_ratio 参数，官方只出 16:9（768P 常见 1366×768）。
 * 用户选 9:16 时：
 *   1. 先用 MiniMax image-01 生成 9:16 首帧，再走图生视频（输出跟随首帧比例）；
 *   2. 落盘后解析 MP4 tkhd 宽高；若仍是横屏且本机有 ffmpeg，再居中裁成 9:16；
 *   3. 任务上保存探测到的真实比例，界面不得把横屏标成 9:16。
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { AspectRatio } from './video-rules';

export interface VideoDimensions {
  width: number;
  height: number;
}

export function aspectFromDimensions(width: number, height: number): AspectRatio | '1:1' | string {
  if (!(width > 0) || !(height > 0)) return '16:9';
  const ratio = width / height;
  if (Math.abs(ratio - 9 / 16) < 0.08) return '9:16';
  if (Math.abs(ratio - 16 / 9) < 0.08) return '16:9';
  if (Math.abs(ratio - 1) < 0.08) return '1:1';
  return width >= height ? '16:9' : '9:16';
}

function readBox(buffer: Buffer, offset: number): { type: string; size: number; header: number } | null {
  if (offset + 8 > buffer.length) return null;
  let size = buffer.readUInt32BE(offset);
  const type = buffer.toString('ascii', offset + 4, offset + 8);
  let header = 8;
  if (size === 1) {
    if (offset + 16 > buffer.length) return null;
    size = Number(buffer.readBigUInt64BE(offset + 8));
    header = 16;
  } else if (size === 0) {
    size = buffer.length - offset;
  }
  if (size < header) return null;
  return { type, size, header };
}

/** 从 MP4 tkhd 读取显示宽高（16.16 定点）。读不到返回 null。 */
export function probeMp4Dimensions(buffer: Buffer): VideoDimensions | null {
  const walk = (start: number, end: number): VideoDimensions | null => {
    let offset = start;
    while (offset + 8 <= end && offset + 8 <= buffer.length) {
      const box = readBox(buffer, offset);
      if (!box) break;
      const content = offset + box.header;
      const next = offset + box.size;
      if (box.type === 'tkhd' && content + 84 <= buffer.length) {
        const version = buffer[content];
        const dimAt = version === 1 ? content + 88 : content + 76;
        if (dimAt + 8 <= buffer.length) {
          const width = buffer.readUInt32BE(dimAt) / 65536;
          const height = buffer.readUInt32BE(dimAt + 4) / 65536;
          if (width >= 2 && height >= 2) return { width: Math.round(width), height: Math.round(height) };
        }
      }
      if (['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(box.type)) {
        const found = walk(content, Math.min(next, buffer.length));
        if (found) return found;
      }
      if (box.size < 8) break;
      offset = next;
    }
    return null;
  };
  return walk(0, buffer.length);
}

export function ffmpegPresent(): boolean {
  try {
    return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

/** 把横屏成片居中裁成竖屏。失败返回 null，调用方保留原片并改用真实比例。 */
export function cropVideoToAspect(buffer: Buffer, aspect: AspectRatio): Buffer | null {
  if (!ffmpegPresent()) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-video-aspect-'));
  const input = path.join(dir, 'in.mp4');
  const output = path.join(dir, 'out.mp4');
  try {
    fs.writeFileSync(input, buffer);
    const crop = aspect === '9:16'
      ? 'crop=trunc(ih*9/16/2)*2:ih:(iw-ow)/2:0,scale=768:1366:force_original_aspect_ratio=decrease,pad=768:1366:(ow-iw)/2:(oh-ih)/2'
      : 'crop=iw:trunc(iw*9/16/2)*2:0:(ih-oh)/2,scale=1366:768:force_original_aspect_ratio=decrease,pad=1366:768:(ow-iw)/2:(oh-ih)/2';
    const result = spawnSync('ffmpeg', ['-y', '-i', input, '-vf', crop, '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'aac', '-movflags', '+faststart', output], { stdio: 'ignore' });
    if (result.status !== 0 || !fs.existsSync(output)) return null;
    return fs.readFileSync(output);
  } catch {
    return null;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function enforceRequestedAspect(
  buffer: Buffer,
  requested: AspectRatio,
): Promise<{ buffer: Buffer; aspect: AspectRatio; width: number | null; height: number | null; cropped: boolean }> {
  const probed = probeMp4Dimensions(buffer);
  const actual = probed ? aspectFromDimensions(probed.width, probed.height) : null;
  if (actual === requested) {
    return { buffer, aspect: requested, width: probed?.width ?? null, height: probed?.height ?? null, cropped: false };
  }
  if (actual && actual !== requested) {
    const cropped = cropVideoToAspect(buffer, requested);
    if (cropped) {
      const again = probeMp4Dimensions(cropped);
      const nextAspect = again ? aspectFromDimensions(again.width, again.height) : requested;
      if (nextAspect === requested) {
        return { buffer: cropped, aspect: requested, width: again?.width ?? null, height: again?.height ?? null, cropped: true };
      }
    }
    const fallback: AspectRatio = actual === '9:16' ? '9:16' : '16:9';
    return { buffer, aspect: fallback, width: probed?.width ?? null, height: probed?.height ?? null, cropped: false };
  }
  return { buffer, aspect: requested, width: probed?.width ?? null, height: probed?.height ?? null, cropped: false };
}
