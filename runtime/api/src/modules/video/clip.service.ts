import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { sniffMediaType } from '../../common/provenance/remote-media';
import { appendSignedMediaQuery } from '../../common/media-access';
import { fetchRemoteMedia } from '../../common/provenance/remote-media';
import {
  CLIP_QUOTA_MESSAGE,
  clipDailyCapCny,
  clipQuotaExceeded,
  estimateClipCostCny,
} from './clip-cost';
import {
  FFMPEG_MISSING_MESSAGE,
  buildClipRenderArgs,
  buildExtractAudioArgs,
  ffmpegPresent,
  makeClipWorkDir,
  probeDurationSeconds,
  readWorkFile,
  removeWorkDir,
  runFfmpeg,
  writeWorkFile,
  type CropMode,
} from './clip-ffmpeg';
import { clipSrt, pickHighlightClips, CLIP_PLATFORMS, type HighlightClip } from './clip-highlights';
import { MemoryClipStore, type ClipJobRecord, type ClipStore } from './clip-store';
import {
  STT_MAX_SECONDS,
  STT_MISSING_KEY_MESSAGE,
  mergeTranscripts,
  offsetTranscript,
  resolveSttApiKey,
  transcribeAudio,
  type SttTranscript,
} from './clip-stt';
import { MemoryVideoLedger, type VideoLedger } from './video-ledger';
import {
  VIDEO_FILE_RE,
  VideoFileStore,
  loadVideoPersistConfig,
  persistVideoBuffer,
  type PersistedVideo,
} from './video-persist';

export const CLIP_MAX_BYTES_DEFAULT = 80 * 1024 * 1024;
export const CLIP_ALLOWED_MIME = new Set(['video/mp4', 'video/quicktime']);

export interface ClipRuntime {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  ffmpegPresent?: () => boolean;
  persistImpl?: (buffer: Buffer) => Promise<PersistedVideo | null>;
  transcribeImpl?: (buffer: Buffer) => Promise<SttTranscript>;
  renderImpl?: (input: {
    source: Buffer;
    start: number;
    duration: number;
    cropMode: CropMode;
    srt: string;
  }) => Promise<Buffer>;
  extractAudioImpl?: (source: Buffer, start?: number, duration?: number) => Promise<Buffer>;
  probeDurationImpl?: (source: Buffer) => Promise<number>;
}

export interface CreateClipInput {
  sourceJobId?: string;
  contentBase64?: string;
  mimeType?: string;
  name?: string;
  cropMode?: string;
  fileBuffer?: Buffer;
}

function fail(message: string, status = HttpStatus.BAD_REQUEST): never {
  throw new HttpException({ message, error: 'CLIP_REJECTED' }, status);
}

function presentJob(job: ClipJobRecord) {
  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    sourceKind: job.sourceKind,
    sourceJobId: job.sourceJobId,
    sourceUrl: job.sourceUrl,
    sourceName: job.sourceName,
    cropMode: job.cropMode,
    durationSeconds: job.durationSeconds,
    transcript: job.transcript,
    highlights: job.highlights.map((clip) => ({
      ...clip,
      playbackUrl: clip.videoUrl ? appendSignedMediaQuery(clip.videoUrl, job.tenantId) : clip.videoUrl,
    })),
    costCny: job.costCny,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

@Injectable()
export class ClipService {
  private readonly logger = new Logger(ClipService.name);

  constructor(
    private readonly store: ClipStore = new MemoryClipStore(),
    private readonly videos: VideoLedger = new MemoryVideoLedger(),
    private readonly runtime: ClipRuntime = {},
  ) {}

  capabilities() {
    const env = this.env();
    const hasFfmpeg = this.runtime.ffmpegPresent ? this.runtime.ffmpegPresent() : ffmpegPresent();
    const hasKey = Boolean(resolveSttApiKey(env));
    return {
      ffmpeg: hasFfmpeg,
      sttConfigured: hasKey || this.localSttStub(),
      dailyCapCny: clipDailyCapCny(env),
      ffmpegMessage: hasFfmpeg ? null : FFMPEG_MISSING_MESSAGE,
      sttMessage: hasKey || this.localSttStub() ? null : STT_MISSING_KEY_MESSAGE,
    };
  }

  async list(tenantId: string) {
    const jobs = await this.store.list(tenantId);
    return { jobs: jobs.map((job) => presentJob(job)) };
  }

  async get(tenantId: string, id: string) {
    const job = await this.store.get(tenantId, id);
    if (!job) fail('切片任务不存在或已经删除', HttpStatus.NOT_FOUND);
    return presentJob(job);
  }

  async create(tenantId: string, userId: string, input: CreateClipInput, opts: { wait?: boolean } = {}) {
    const env = this.env();
    if (!resolveSttApiKey(env) && !this.runtime.transcribeImpl && !this.localSttStub()) {
      fail(STT_MISSING_KEY_MESSAGE, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const hasFfmpeg = this.runtime.ffmpegPresent ? this.runtime.ffmpegPresent() : ffmpegPresent();
    if (!hasFfmpeg && !this.runtime.renderImpl) {
      fail(FFMPEG_MISSING_MESSAGE, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const spent = await this.store.todayCostCny(tenantId, this.now());
    if (clipQuotaExceeded(spent, 0.01, env) || spent >= clipDailyCapCny(env)) {
      fail(CLIP_QUOTA_MESSAGE, HttpStatus.PAYMENT_REQUIRED);
    }

    const cropMode: CropMode = input.cropMode === 'safe' ? 'safe' : 'center';
    const source = await this.resolveSource(tenantId, userId, input);
    const now = this.now().toISOString();
    const job: ClipJobRecord = {
      id: randomUUID(),
      tenantId,
      userId,
      sourceKind: source.kind,
      sourceJobId: source.jobId,
      sourceUrl: source.url,
      sourceName: source.name,
      cropMode,
      status: 'queued',
      progress: 5,
      durationSeconds: null,
      transcript: null,
      highlights: [],
      costCny: 0,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.save(job);

    const run = this.process(job, source.buffer).catch((error) => {
      this.logger.warn(`clip job ${job.id} failed: ${error instanceof Error ? error.message : 'unknown'}`);
    });
    if (opts.wait) await run;
    const latest = (await this.store.get(tenantId, job.id)) || job;
    return presentJob(latest);
  }

  async createDrafts(tenantId: string, userId: string, jobId: string, highlightIndex: number) {
    const job = await this.store.get(tenantId, jobId);
    if (!job) fail('切片任务不存在或已经删除', HttpStatus.NOT_FOUND);
    if (job.status !== 'completed') fail('切片还没有完成，暂时不能转入发布草稿');
    const highlight = job.highlights[highlightIndex];
    if (!highlight) fail('没有找到这个高光片段');
    if (!highlight.videoUrl) fail('这个片段还没有可发布的成片');
    const drafts = [];
    for (const platform of CLIP_PLATFORMS) {
      const pack = highlight.platforms[platform];
      const created = await this.store.createDraft({
        tenantId,
        userId,
        title: pack.title,
        body: `${pack.caption}\n${pack.topics.join(' ')}`,
        tags: pack.topics,
        mediaUrl: highlight.videoUrl,
        platform,
      });
      drafts.push({ id: created.id, platform, title: pack.title, topics: pack.topics });
    }
    return { drafts, notice: '已写入五个平台的发布草稿，最终发布仍需你亲自确认。' };
  }

  private env(): Record<string, string | undefined> {
    return this.runtime.env ?? process.env;
  }

  /** 仅非生产且 AI_LOCAL_STUB=1 时使用本地口播稿，避免开发环境误打真实转写。 */
  private localSttStub(): boolean {
    const env = this.env();
    return env.AI_LOCAL_STUB === '1' && env.NODE_ENV !== 'production';
  }

  private now(): Date {
    return this.runtime.now ? this.runtime.now() : new Date();
  }

  private maxBytes(): number {
    const n = Number(this.env().CLIP_VIDEO_MAX_BYTES || this.env().VIDEO_MAX_BYTES);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : CLIP_MAX_BYTES_DEFAULT;
  }

  private async resolveSource(tenantId: string, userId: string, input: CreateClipInput): Promise<{
    kind: 'upload' | 'job';
    jobId: string | null;
    url: string | null;
    name: string | null;
    buffer: Buffer;
  }> {
    if (input.sourceJobId) {
      const job = await this.videos.job(tenantId, String(input.sourceJobId));
      if (!job) fail('没有找到这条已保存的视频，或它不属于当前工作区');
      if (job.status !== 'completed' || !job.videoUrl) fail('这条视频还没有可切片的成片');
      const buffer = await this.readPersistedVideo(job.videoUrl);
      return { kind: 'job', jobId: job.id, url: job.videoUrl, name: job.prompt.slice(0, 40), buffer };
    }

    let buffer = input.fileBuffer;
    if (!buffer && typeof input.contentBase64 === 'string' && input.contentBase64.trim()) {
      try {
        buffer = Buffer.from(input.contentBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
      } catch {
        fail('视频内容无法读取，请重新选择后再上传');
      }
    }
    if (!buffer?.length) fail('请上传长视频，或选择一条已经保存的视频');
    if (buffer.length > this.maxBytes()) fail(`视频超过 ${Math.floor(this.maxBytes() / (1024 * 1024))}MB，请压缩后再上传`);
    const sniffed = sniffMediaType(buffer);
    if (!sniffed || !CLIP_ALLOWED_MIME.has(sniffed)) fail('只支持 MP4 或 MOV 视频，请转换格式后再上传');
    const persisted = await this.persist(buffer, tenantId, userId);
    return {
      kind: 'upload',
      jobId: null,
      url: persisted?.url ?? null,
      name: sanitizeName(input.name),
      buffer,
    };
  }

  private async readPersistedVideo(url: string): Promise<Buffer> {
    const env = this.env();
    const cfg = loadVideoPersistConfig(env);
    const fileMatch = String(url).match(/\/video\/media\/([a-f0-9]{32}\.mp4)/);
    if (fileMatch && VIDEO_FILE_RE.test(fileMatch[1])) {
      const found = await new VideoFileStore(cfg.storeDir).stat(fileMatch[1]);
      if (found) return fs.promises.readFile(found.path);
    }
    if (/^https:\/\//i.test(url)) {
      const downloaded = await fetchRemoteMedia(url, {
        maxBytes: this.maxBytes(),
        timeoutMs: cfg.timeoutMs,
        fetchImpl: this.runtime.fetchImpl,
      });
      return downloaded.buffer;
    }
    fail('已保存视频无法读取，请重新上传后再切片');
  }

  private async persist(buffer: Buffer, tenantId: string, userId: string): Promise<PersistedVideo | null> {
    if (this.runtime.persistImpl) return this.runtime.persistImpl(buffer);
    return persistVideoBuffer(buffer, { env: this.env(), tenantId, userId, fetchImpl: this.runtime.fetchImpl });
  }

  private async process(job: ClipJobRecord, source: Buffer): Promise<void> {
    const env = this.env();
    try {
      await this.patch(job, { status: 'extracting', progress: 15 });
      const duration = await this.probe(source);
      job.durationSeconds = duration;
      const previewCost = estimateClipCostCny(duration, 5, env);
      const spent = await this.store.todayCostCny(job.tenantId, this.now());
      if (clipQuotaExceeded(spent, previewCost.totalCny, env)) {
        fail(CLIP_QUOTA_MESSAGE, HttpStatus.PAYMENT_REQUIRED);
      }

      await this.patch(job, { status: 'transcribing', progress: 35, durationSeconds: duration });
      const transcript = await this.transcribeSource(source, duration);
      job.transcript = transcript;

      await this.patch(job, { status: 'highlighting', progress: 55, transcript });
      const highlights = pickHighlightClips(transcript, duration);
      if (highlights.length < 1) fail('没有识别到可用的高光片段，请换一段口播更完整的视频');

      await this.patch(job, { status: 'rendering', progress: 70, highlights });
      const rendered: HighlightClip[] = [];
      for (const clip of highlights) {
        const srt = clipSrt(transcript.segments, clip.start, clip.end);
        const output = await this.renderClip(source, clip.start, clip.duration, job.cropMode, srt);
        const persisted = await this.persist(output, job.tenantId, job.userId);
        rendered.push({ ...clip, videoUrl: persisted?.url ?? null });
      }

      const cost = estimateClipCostCny(duration, rendered.length, env);
      await this.store.recordCost({ tenantId: job.tenantId, jobId: job.id, cny: cost.totalCny, model: 'asr-1.0+ffmpeg-clip' });
      await this.store.bumpVideoUsage(job.tenantId, rendered.length);
      await this.patch(job, {
        status: 'completed',
        progress: 100,
        highlights: rendered,
        costCny: cost.totalCny,
        errorMessage: null,
      });
    } catch (error) {
      const message = error instanceof HttpException
        ? String((error.getResponse() as { message?: string }).message || CLIP_QUOTA_MESSAGE)
        : error instanceof Error
          ? error.message
          : '切片失败，请稍后重试';
      await this.patch(job, { status: 'failed', progress: 100, errorMessage: message });
    }
  }

  private async patch(job: ClipJobRecord, patch: Partial<ClipJobRecord>): Promise<void> {
    Object.assign(job, patch, { updatedAt: this.now().toISOString() });
    await this.store.save(job);
  }

  private async probe(source: Buffer): Promise<number> {
    if (this.runtime.probeDurationImpl) return this.runtime.probeDurationImpl(source);
    const dir = makeClipWorkDir();
    try {
      const input = writeWorkFile(dir, 'in.mp4', source);
      return probeDurationSeconds(input, dir) || 30;
    } finally {
      removeWorkDir(dir);
    }
  }

  private async transcribeSource(source: Buffer, duration: number): Promise<SttTranscript> {
    const parts: SttTranscript[] = [];
    const chunk = STT_MAX_SECONDS;
    for (let start = 0; start < Math.max(duration, 1); start += chunk) {
      const len = Math.min(chunk, Math.max(duration - start, 1));
      const audio = await this.extractAudio(source, start, len);
      const piece = this.runtime.transcribeImpl
        ? await this.runtime.transcribeImpl(audio)
        : this.localSttStub() && !resolveSttApiKey(this.env())
          ? localStubTranscript(duration)
          : await transcribeAudio(audio, { env: this.env(), fetchImpl: this.runtime.fetchImpl });
      parts.push(offsetTranscript(piece, start));
      if (duration <= chunk) break;
    }
    return mergeTranscripts(parts);
  }

  private async extractAudio(source: Buffer, start: number, duration: number): Promise<Buffer> {
    if (this.runtime.extractAudioImpl) return this.runtime.extractAudioImpl(source, start, duration);
    const dir = makeClipWorkDir();
    try {
      writeWorkFile(dir, 'in.mp4', source);
      const args = buildExtractAudioArgs(`${dir}/in.mp4`, `${dir}/speech.wav`, dir, start, duration);
      const ran = runFfmpeg(args);
      if (!ran.ok) throw new Error('抽取口播音频失败，请确认视频里有人声轨道');
      return readWorkFile(dir, 'speech.wav');
    } finally {
      removeWorkDir(dir);
    }
  }

  private async renderClip(source: Buffer, start: number, duration: number, cropMode: CropMode, srt: string): Promise<Buffer> {
    if (this.runtime.renderImpl) return this.runtime.renderImpl({ source, start, duration, cropMode, srt });
    const dir = makeClipWorkDir();
    try {
      writeWorkFile(dir, 'in.mp4', source);
      writeWorkFile(dir, 'clip.srt', srt || '1\n00:00:00,000 --> 00:00:01,000\n.\n');
      const args = buildClipRenderArgs({
        inputPath: `${dir}/in.mp4`,
        outputPath: `${dir}/out.mp4`,
        subtitlePath: `${dir}/clip.srt`,
        start,
        duration,
        cropMode,
        workDir: dir,
      });
      const ran = runFfmpeg(args, 180_000);
      if (!ran.ok) throw new Error('竖屏成片失败，请稍后重试');
      return readWorkFile(dir, 'out.mp4');
    } finally {
      removeWorkDir(dir);
    }
  }
}

function sanitizeName(name: string | undefined): string | null {
  const value = String(name || '').replace(/[^\w.\u4e00-\u9fff-]+/g, '').slice(0, 80);
  return value || null;
}

function localStubTranscript(duration: number): SttTranscript {
  const end = Math.max(duration, 12);
  const lines = [
    '为什么很多人第一步就做错了。',
    '今天用三步讲清楚。',
    '先准备材料，再按顺序操作。',
    '最后检查结果，记住这个关键细节。',
  ];
  const slice = end / lines.length;
  return {
    text: lines.join(''),
    duration: end,
    segments: lines.map((text, index) => ({
      id: index,
      start: Math.round(index * slice * 1000) / 1000,
      end: Math.round((index === lines.length - 1 ? end : (index + 1) * slice) * 1000) / 1000,
      speaker: 'S1',
      text,
    })),
  };
}
