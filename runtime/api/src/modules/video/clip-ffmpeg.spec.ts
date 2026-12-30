import * as os from 'node:os';
import * as path from 'node:path';
import { assertSafeFfmpegToken, assertSafeMediaPath } from './clip-paths';
import { buildClipRenderArgs, buildExtractAudioArgs, cropFilter } from './clip-ffmpeg';

describe('FFmpeg 参数安全构造', () => {
  const workDir = path.join(os.tmpdir(), 'cf-clip-safe');

  it('拒绝路径穿越和命令注入字符', () => {
    expect(() => assertSafeMediaPath(workDir, '../etc/passwd')).toThrow('路径');
    expect(() => assertSafeMediaPath(workDir, 'in.mp4; rm -rf /')).toThrow('路径');
    expect(() => assertSafeFfmpegToken('in.mp4 && reboot')).toThrow('FFmpeg');
    expect(() => assertSafeFfmpegToken('$(whoami)')).toThrow('FFmpeg');
  });

  it('成片参数只包含安全时间、固定滤镜和工作目录内文件', () => {
    const args = buildClipRenderArgs({
      workDir,
      inputPath: path.join(workDir, 'in.mp4'),
      outputPath: path.join(workDir, 'out.mp4'),
      subtitlePath: path.join(workDir, 'clip.srt'),
      start: 3.2,
      duration: 18,
      cropMode: 'center',
    });
    expect(args).toContain('-ss');
    expect(args).toContain('3.200');
    expect(args.join(' ')).toContain('crop=');
    expect(args.join(' ')).toContain('subtitles=');
    expect(args.some((item) => item.includes('..'))).toBe(false);
    expect(args).not.toContain('sh');
  });

  it('安全区裁剪与居中裁剪使用不同滤镜，抽音频参数不含用户原文', () => {
    expect(cropFilter('safe')).not.toBe(cropFilter('center'));
    const args = buildExtractAudioArgs(path.join(workDir, 'in.mp4'), path.join(workDir, 'speech.wav'), workDir, 0, 12);
    expect(args).toContain('wav');
    expect(args.join(' ')).not.toMatch(/[;&|]/);
  });

  it('拒绝把穿越路径写进成片命令', () => {
    expect(() => buildClipRenderArgs({
      workDir,
      inputPath: path.join(workDir, '..', 'secret.mp4'),
      outputPath: path.join(workDir, 'out.mp4'),
      subtitlePath: path.join(workDir, 'clip.srt'),
      start: 0,
      duration: 10,
      cropMode: 'center',
    })).toThrow();
  });
});
