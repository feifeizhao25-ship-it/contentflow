import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { assertSafeFfmpegToken, assertSafeMediaPath, safeSeconds } from './clip-paths';

export type CropMode = 'center' | 'safe';

export const FFMPEG_MISSING_MESSAGE =
  '本机没有检测到 FFmpeg，无法抽取口播音频或生成 9:16 竖屏成片。请安装 FFmpeg 后再试。';

export function ffmpegPresent(): boolean {
  try {
    return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

export function ffprobePresent(): boolean {
  try {
    return spawnSync('ffprobe', ['-version'], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

export function resolveSubtitleFont(): { fontFile: string; fontName: string } | null {
  const candidates = [
    { fontFile: '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc', fontName: 'WenQuanYi Micro Hei' },
    { fontFile: '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf', fontName: 'Droid Sans Fallback' },
    { fontFile: '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', fontName: 'Noto Sans CJK SC' },
    { fontFile: '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', fontName: 'Noto Sans CJK SC' },
  ];
  return candidates.find((item) => fs.existsSync(item.fontFile)) ?? null;
}

export function cropFilter(mode: CropMode): string {
  if (mode === 'safe') {
    return 'crop=trunc(ih*9/16/2)*2:trunc(ih*0.92/2)*2:(iw-ow)/2:(ih-oh)/2,scale=768:1366:force_original_aspect_ratio=decrease,pad=768:1366:(ow-iw)/2:(oh-ih)/2';
  }
  return 'crop=trunc(ih*9/16/2)*2:ih:(iw-ow)/2:0,scale=768:1366:force_original_aspect_ratio=decrease,pad=768:1366:(ow-iw)/2:(oh-ih)/2';
}

export interface ClipRenderRequest {
  inputPath: string;
  outputPath: string;
  subtitlePath: string;
  start: number;
  duration: number;
  cropMode: CropMode;
  workDir: string;
}

/** 只返回 argv 数组，调用方必须 spawn 且 shell:false。 */
export function buildClipRenderArgs(req: ClipRenderRequest): string[] {
  const input = assertSafeMediaPath(req.workDir, path.relative(req.workDir, req.inputPath) || path.basename(req.inputPath));
  const output = assertSafeMediaPath(req.workDir, path.relative(req.workDir, req.outputPath) || path.basename(req.outputPath));
  const subtitle = assertSafeMediaPath(req.workDir, path.relative(req.workDir, req.subtitlePath) || path.basename(req.subtitlePath));
  if (path.dirname(input) !== path.resolve(req.workDir) && !input.startsWith(path.resolve(req.workDir))) {
    throw new Error('输入文件不在工作目录');
  }
  const start = safeSeconds(req.start);
  const duration = safeSeconds(req.duration, 120);
  const crop = cropFilter(req.cropMode === 'safe' ? 'safe' : 'center');
  const font = resolveSubtitleFont();
  const subtitleFilter = font
    ? `subtitles=${escapeFilterPath(subtitle)}:fontsdir=${escapeFilterPath(path.dirname(font.fontFile))}:force_style='FontName=${font.fontName},FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Alignment=2,MarginV=80'`
    : `subtitles=${escapeFilterPath(subtitle)}:force_style='FontSize=18,PrimaryColour=&H00FFFFFF,Outline=2,Alignment=2,MarginV=80'`;
  const vf = `${crop},${subtitleFilter}`;
  return [
    '-y',
    '-ss', start,
    '-t', duration,
    '-i', input,
    '-vf', vf,
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '20',
    '-c:a', 'aac',
    '-movflags', '+faststart',
    output,
  ];
}

export function buildExtractAudioArgs(inputPath: string, outputPath: string, workDir: string, start = 0, duration?: number): string[] {
  const input = assertSafeMediaPath(workDir, path.relative(workDir, inputPath) || path.basename(inputPath));
  const output = assertSafeMediaPath(workDir, path.relative(workDir, outputPath) || path.basename(outputPath));
  const args = ['-y'];
  if (start > 0) args.push('-ss', safeSeconds(start));
  if (duration != null) args.push('-t', safeSeconds(duration, 500));
  args.push('-i', input, '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', output);
  return args;
}

function escapeFilterPath(file: string): string {
  return file.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export function runFfmpeg(args: string[], timeoutMs = 120_000): { ok: boolean; stderr: string } {
  for (const arg of args) {
    if (arg.includes('\0')) throw new Error('FFmpeg 参数不安全');
  }
  const result = spawnSync('ffmpeg', args, { encoding: 'utf8', timeout: timeoutMs, shell: false });
  return { ok: result.status === 0, stderr: String(result.stderr || '') };
}

export function probeDurationSeconds(filePath: string, workDir: string): number | null {
  const safe = assertSafeMediaPath(workDir, path.relative(workDir, filePath) || path.basename(filePath));
  if (ffprobePresent()) {
    const result = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', safe], {
      encoding: 'utf8',
      timeout: 20_000,
      shell: false,
    });
    const n = Number(String(result.stdout || '').trim());
    if (result.status === 0 && Number.isFinite(n) && n > 0) return n;
  }
  const fallback = spawnSync('ffmpeg', ['-i', safe], { encoding: 'utf8', timeout: 20_000, shell: false });
  const match = String(fallback.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export function makeClipWorkDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cf-video-clip-'));
}

export function writeWorkFile(workDir: string, name: string, data: Buffer | string): string {
  const safeName = assertSafeFfmpegToken(name);
  const full = assertSafeMediaPath(workDir, safeName);
  fs.writeFileSync(full, data);
  return full;
}

export function readWorkFile(workDir: string, name: string): Buffer {
  const full = assertSafeMediaPath(workDir, assertSafeFfmpegToken(name));
  return fs.readFileSync(full);
}

export function removeWorkDir(workDir: string): void {
  fs.rmSync(workDir, { recursive: true, force: true });
}
