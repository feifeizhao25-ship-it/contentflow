import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { CacheService } from '../../../cache/cache.service';
import { decryptSecret, encryptSecret } from '../../developer/webhook-delivery';
import { PlatformAdapter, PlatformPayload, AdapterResult, PlatformCapabilities } from './adapter.interface';
import { bilibiliSignedHeaders } from './bilibili-sign';
import {
  beijingParts,
  bilibiliCredentials,
  asAdapterResult,
  filenameFromUrl,
  intEnv,
  loadMediaBytes,
  type OfficialAdapterDeps,
} from './official-runtime';

const TOKEN_URL = 'https://api.bilibili.com/x/account-oauth2/v1/token';
const REFRESH_URL = 'https://api.bilibili.com/x/account-oauth2/v1/refresh_token';
const INIT_URL = 'https://member.bilibili.com/arcopen/fn/archive/video/init';
const SMALL_UPLOAD_URL = 'https://openupos.bilivideo.com/video/v2/upload';
const PART_UPLOAD_URL = 'https://openupos.bilivideo.com/video/v2/part/upload';
const COMPLETE_URL = 'https://member.bilibili.com/arcopen/fn/archive/video/complete';
const COVER_URL = 'https://member.bilibili.com/arcopen/fn/archive/cover/upload';
const ADD_URL = 'https://member.bilibili.com/arcopen/fn/archive/add-by-utoken';
const VIEW_URL = 'https://member.bilibili.com/arcopen/fn/archive/view';
const SMALL_FILE_LIMIT = 100 * 1024 * 1024;
const PART_SIZE = 10 * 1024 * 1024;
const SPECIAL_FILING = /短剧|漫剧|微短剧|网络剧/;

interface TokenBundle {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

/**
 * B 站开放平台官方投稿适配器。
 * 凭证未配齐时 isLive 为 false，调用明确失败，不影响人工确认与浏览器助手链路。
 */
@Injectable()
export class BilibiliAdapter implements PlatformAdapter {
  private readonly logger = new Logger(BilibiliAdapter.name);
  private readonly memoryCount = new Map<string, number>();
  private readonly memoryTokens = new Map<string, TokenBundle>();

  platform = 'bilibili';

  private deps: OfficialAdapterDeps = {};

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  useDeps(deps: OfficialAdapterDeps): this {
    this.deps = deps;
    return this;
  }

  get isLive(): boolean {
    return Boolean(bilibiliCredentials(this.env()));
  }

  async getCapabilities(_accountId: string): Promise<PlatformCapabilities> {
    return {
      publishLevel: 'L5',
      supports: { text: true, images: false, video: true, schedule: true, coverUpload: true, hashtags: true },
    };
  }

  async validate(payload: PlatformPayload): Promise<AdapterResult<null>> {
    if (!payload.title) return { ok: false, humanMessage: '请填写标题', errorCode: 'MISSING_TITLE' };
    if (payload.title.length > 80) return { ok: false, humanMessage: '标题长度不能超过 80 个字符', errorCode: 'TITLE_TOO_LONG' };
    if (!payload.extra?.tid) return { ok: false, humanMessage: '请选择 B 站投稿分区', errorCode: 'MISSING_TID' };
    if (!payload.mediaUrls?.length) return { ok: false, humanMessage: '视频稿件必须包含视频文件', errorCode: 'MISSING_VIDEO' };
    const filing = this.filingReminder(payload);
    if (filing) return { ok: true, data: null, humanMessage: filing };
    return { ok: true, data: null };
  }

  async exchangeAuthorizationCode(code: string): Promise<AdapterResult<TokenBundle>> {
    const creds = bilibiliCredentials(this.env());
    if (!creds) return this.unconfigured();
    const url = `${TOKEN_URL}?client_id=${encodeURIComponent(creds.clientId)}&client_secret=${encodeURIComponent(creds.clientSecret)}&grant_type=authorization_code&code=${encodeURIComponent(code)}`;
    return this.readToken(url);
  }

  async refreshAccessToken(refreshToken: string): Promise<AdapterResult<TokenBundle>> {
    const creds = bilibiliCredentials(this.env());
    if (!creds) return this.unconfigured();
    const url = `${REFRESH_URL}?client_id=${encodeURIComponent(creds.clientId)}&client_secret=${encodeURIComponent(creds.clientSecret)}&grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`;
    return this.readToken(url);
  }

  authorizeUrl(state: string): AdapterResult<{ authUrl: string }> {
    const creds = bilibiliCredentials(this.env());
    if (!creds) return this.unconfigured();
    if (!creds.redirectUri) {
      return { ok: false, errorCode: 'MISSING_REDIRECT', retryable: false, humanMessage: '尚未配置授权回调地址，暂时无法发起授权。' };
    }
    const authUrl = `https://account.bilibili.com/pc/account-pc/auth/oauth?client_id=${encodeURIComponent(creds.clientId)}&gourl=${encodeURIComponent(creds.redirectUri)}&state=${encodeURIComponent(state)}`;
    return { ok: true, data: { authUrl } };
  }

  async uploadMedia(payload: PlatformPayload): Promise<AdapterResult<{ mediaRefs: { uploadToken: string; coverUrl?: string } }>> {
    const ready = await this.ensureReady(payload);
    if (!ready.ok || !ready.data) return asAdapterResult(ready);
    try {
      const videoUrl = payload.mediaUrls![0];
      const bytes = payload.extra?.videoBytes instanceof Buffer
        ? payload.extra.videoBytes
        : await loadMediaBytes(videoUrl, this.deps);
      const name = filenameFromUrl(videoUrl, 'video.mp4');
      const chunked = bytes.length > SMALL_FILE_LIMIT;
      const initBody = JSON.stringify({ name, utype: chunked ? '0' : '1' });
      const init = await this.signedJson(INIT_URL, initBody, ready.data.accessToken);
      const uploadToken = String(init?.data?.upload_token || '');
      if (init?.code !== 0 || !uploadToken) {
        return { ok: false, errorCode: 'UPLOAD_INIT_FAILED', retryable: true, humanMessage: '视频预处理没有成功，请稍后重试。' };
      }
      if (chunked) {
        const uploaded = await this.uploadParts(uploadToken, bytes);
        if (!uploaded.ok) return asAdapterResult(uploaded);
        const complete = await this.signedJson(`${COMPLETE_URL}?upload_token=${encodeURIComponent(uploadToken)}`, '', ready.data.accessToken);
        if (complete?.code !== 0) {
          return { ok: false, errorCode: 'UPLOAD_COMPLETE_FAILED', retryable: true, humanMessage: '视频合片没有成功，请稍后重试。' };
        }
      } else {
        const put = await this.fetchImpl()(`${SMALL_UPLOAD_URL}?upload_token=${encodeURIComponent(uploadToken)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: new Uint8Array(bytes),
        });
        const putJson = await put.json().catch(() => ({})) as { code?: number };
        if (!put.ok || (putJson.code !== undefined && putJson.code !== 0)) {
          return { ok: false, errorCode: 'UPLOAD_FAILED', retryable: true, humanMessage: '视频上传没有成功，请稍后重试。' };
        }
      }
      let coverUrl: string | undefined;
      if (payload.coverUrl) {
        coverUrl = await this.uploadCover(payload.coverUrl, ready.data.accessToken, payload);
      }
      return { ok: true, data: { mediaRefs: { uploadToken, coverUrl } } };
    } catch (error) {
      this.logger.warn(`Bilibili upload failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return { ok: false, errorCode: 'UPLOAD_FAILED', retryable: true, humanMessage: '视频上传没有成功，请稍后重试。' };
    }
  }

  async createPost(payload: PlatformPayload): Promise<AdapterResult<{ externalId: string; status: string }>> {
    const valid = await this.validate(payload);
    if (!valid.ok) return asAdapterResult(valid);
    const ready = await this.ensureReady(payload);
    if (!ready.ok || !ready.data) return asAdapterResult(ready);
    const uploaded = payload.extra?.uploadToken
      ? { ok: true as const, data: { mediaRefs: { uploadToken: String(payload.extra.uploadToken), coverUrl: payload.extra.coverUrl as string | undefined } } }
      : await this.uploadMedia(payload);
    if (!uploaded.ok || !uploaded.data) return asAdapterResult(uploaded);
    const tags = (payload.hashtags || []).map((tag) => tag.replace(/^#/, '')).filter(Boolean);
    const tag = (tags.length ? tags : ['生活']).join(',').slice(0, 200);
    const body = JSON.stringify({
      title: payload.title,
      cover: uploaded.data.mediaRefs.coverUrl,
      tid: Number(payload.extra?.tid),
      desc: String(payload.body || '').slice(0, 250),
      tag,
      copyright: Number(payload.extra?.copyright || 1),
      no_reprint: Number(payload.extra?.noReprint || 0),
      ...(Number(payload.extra?.copyright) === 2 ? { source: String(payload.extra?.source || '') } : {}),
    });
    const submitted = await this.signedJson(
      `${ADD_URL}?upload_token=${encodeURIComponent(uploaded.data.mediaRefs.uploadToken)}`,
      body,
      ready.data.accessToken,
    );
    const resourceId = String(submitted?.data?.resource_id || '');
    if (submitted?.code !== 0 || !resourceId) {
      return { ok: false, errorCode: 'SUBMIT_FAILED', retryable: true, humanMessage: '稿件提交没有成功，请核对分区、标题和标签后重试。' };
    }
    await this.bumpDailyCount(payload.extra?.accountId || '');
    const filing = this.filingReminder(payload);
    return {
      ok: true,
      data: { externalId: resourceId, status: 'submitted' },
      humanMessage: filing || '稿件已提交，正在等待审核。',
    };
  }

  async queryStatus(accountId: string, externalId: string): Promise<AdapterResult<{ status: string }>> {
    if (!this.isLive) return this.unconfigured();
    const token = await this.resolveToken({ platform: 'bilibili', contentId: '', extra: { accountId } });
    if (!token.ok || !token.data) return asAdapterResult(token);
    const view = await this.signedGet(`${VIEW_URL}?resource_id=${encodeURIComponent(externalId)}`, token.data.accessToken);
    if (view?.code !== 0) {
      return { ok: false, errorCode: 'QUERY_FAILED', retryable: true, humanMessage: '稿件状态暂时查不到，请稍后重试。' };
    }
    const state = Number(view?.data?.state ?? view?.data?.addit_info?.state);
    const reject = String(view?.data?.addit_info?.reject_reason || '');
    if (reject) return { ok: true, data: { status: 'rejected' }, humanMessage: '稿件未通过审核，请按平台说明修改后重投。' };
    if (state === 0 || view?.data?.video_info?.share_url) {
      return { ok: true, data: { status: 'published' }, humanMessage: '稿件已对外开放。' };
    }
    return { ok: true, data: { status: 'reviewing' }, humanMessage: '稿件仍在审核中。' };
  }

  private env(): NodeJS.ProcessEnv {
    return this.deps.env ?? process.env;
  }

  private fetchImpl(): typeof fetch {
    return this.deps.fetchImpl ?? fetch;
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }

  private unconfigured<T>(): AdapterResult<T> {
    return {
      ok: false,
      errorCode: 'OFFICIAL_API_UNCONFIGURED',
      retryable: false,
      humanMessage: '尚未配齐开放平台应用凭证，暂时不能走官方投稿。请先用多端燕浏览器助手在创作中心填单，由你亲自投稿。',
    };
  }

  private filingReminder(payload: PlatformPayload): string | null {
    const text = `${payload.title || ''}\n${payload.body || ''}\n${(payload.hashtags || []).join(' ')}`;
    if (!SPECIAL_FILING.test(text)) return null;
    return '短剧、漫剧等内容需专项备案。请确认备案完成后再投稿，避免稿件被退回。';
  }

  private async ensureReady(payload: PlatformPayload): Promise<AdapterResult<TokenBundle>> {
    if (!this.isLive) return this.unconfigured();
    const pace = await this.checkPace(payload);
    if (!pace.ok) return asAdapterResult(pace);
    return this.resolveToken(payload);
  }

  private async checkPace(payload: PlatformPayload): Promise<AdapterResult<null>> {
    const env = this.env();
    const dailyLimit = intEnv(env, 'BILIBILI_DAILY_PUBLISH_LIMIT', 5);
    const peakStart = intEnv(env, 'BILIBILI_PEAK_START_HOUR', 19);
    const peakEnd = intEnv(env, 'BILIBILI_PEAK_END_HOUR', 22);
    const scheduled = payload.extra?.scheduledAt ? new Date(String(payload.extra.scheduledAt)) : this.now();
    const when = Number.isNaN(scheduled.getTime()) ? this.now() : scheduled;
    const { hour } = beijingParts(when);
    if (hour >= peakStart && hour < peakEnd) {
      return {
        ok: false,
        errorCode: 'OFFPEAK_REQUIRED',
        retryable: true,
        humanMessage: '当前处于投稿高峰时段，请改到错峰时段再投，以免触发频率限制。',
      };
    }
    const accountId = String(payload.extra?.accountId || 'anonymous');
    const used = await this.readDailyCount(accountId);
    if (used >= dailyLimit) {
      return {
        ok: false,
        errorCode: 'DAILY_LIMIT',
        retryable: true,
        humanMessage: '今日投稿已达上限，请明天再投或改用人工确认发布。',
      };
    }
    return { ok: true, data: null };
  }

  private dailyKey(accountId: string): string {
    return `bilibili:daily:${accountId}:${beijingParts(this.now()).day}`;
  }

  private async readDailyCount(accountId: string): Promise<number> {
    const key = this.dailyKey(accountId);
    if (this.deps.counters) return this.deps.counters.get(key) || 0;
    if (this.cache) {
      const raw = await this.cache.get(key);
      return Number(raw || 0);
    }
    return this.memoryCount.get(key) || 0;
  }

  private async bumpDailyCount(accountId: string): Promise<void> {
    const key = this.dailyKey(accountId || 'anonymous');
    if (this.deps.counters) {
      this.deps.counters.set(key, (this.deps.counters.get(key) || 0) + 1);
      return;
    }
    if (this.cache) {
      const next = await this.cache.incr(key);
      if (next === 1) await this.cache.expire(key, 36 * 3600);
      return;
    }
    this.memoryCount.set(key, (this.memoryCount.get(key) || 0) + 1);
  }

  private async resolveToken(payload: PlatformPayload): Promise<AdapterResult<TokenBundle>> {
    if (payload.extra?.accessToken) {
      const bundle = {
        accessToken: String(payload.extra.accessToken),
        refreshToken: String(payload.extra.refreshToken || ''),
        expiresAt: Number(payload.extra.expiresAt || Date.now() + 3600_000),
      };
      const accountId = String(payload.extra?.accountId || '');
      if (accountId) this.memoryTokens.set(accountId, bundle);
      return { ok: true, data: bundle };
    }
    const accountId = String(payload.extra?.accountId || '');
    const cached = this.memoryTokens.get(accountId);
    if (cached) return { ok: true, data: cached };
    if (!accountId || !this.prisma) {
      return { ok: false, errorCode: 'ACCOUNT_NOT_BOUND', retryable: false, humanMessage: '请先完成官方授权并绑定账号。' };
    }
    const account = await this.prisma.platformAccount.findFirst({ where: { id: accountId, platform: 'bilibili' } });
    if (!account?.auth_data_encrypted) {
      return { ok: false, errorCode: 'ACCOUNT_NOT_BOUND', retryable: false, humanMessage: '请先完成官方授权并绑定账号。' };
    }
    try {
      const accessToken = decryptSecret(account.auth_data_encrypted);
      const refreshToken = account.auth_refresh_token_encrypted ? decryptSecret(account.auth_refresh_token_encrypted) : '';
      const expiresAt = account.auth_expires_at ? account.auth_expires_at.getTime() : 0;
      if (expiresAt && expiresAt - Date.now() > 120_000) {
        return { ok: true, data: { accessToken, refreshToken, expiresAt } };
      }
      if (!refreshToken) {
        return { ok: false, errorCode: 'TOKEN_EXPIRED', retryable: false, humanMessage: '授权已过期，请重新完成官方授权。' };
      }
      const refreshed = await this.refreshAccessToken(refreshToken);
      if (!refreshed.ok || !refreshed.data) return refreshed;
      await this.prisma.platformAccount.update({
        where: { id: account.id },
        data: {
          auth_data_encrypted: encryptSecret(refreshed.data.accessToken),
          auth_refresh_token_encrypted: encryptSecret(refreshed.data.refreshToken),
          auth_expires_at: new Date(refreshed.data.expiresAt),
        },
      });
      return refreshed;
    } catch {
      return { ok: false, errorCode: 'TOKEN_UNREADABLE', retryable: false, humanMessage: '授权信息无法读取，请重新完成官方授权。' };
    }
  }

  private async readToken(url: string): Promise<AdapterResult<TokenBundle>> {
    const response = await this.fetchImpl()(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const json = await response.json().catch(() => ({})) as { code?: number; data?: { access_token?: string; refresh_token?: string; expires_in?: number } };
    if (json.code !== 0 || !json.data?.access_token || !json.data.refresh_token) {
      return { ok: false, errorCode: 'OAUTH_FAILED', retryable: false, humanMessage: '授权换取凭证没有成功，请重新发起授权。' };
    }
    const expiresIn = Number(json.data.expires_in || 0);
    const expiresAt = expiresIn > 10_000_000_000 ? expiresIn : Date.now() + Math.max(expiresIn, 3600) * 1000;
    return { ok: true, data: { accessToken: json.data.access_token, refreshToken: json.data.refresh_token, expiresAt } };
  }

  private async signedJson(url: string, body: string, accessToken: string): Promise<any> {
    const creds = bilibiliCredentials(this.env())!;
    const headers = bilibiliSignedHeaders({ clientId: creds.clientId, clientSecret: creds.clientSecret, accessToken, body });
    const response = await this.fetchImpl()(url, { method: 'POST', headers, body: body || undefined });
    return response.json().catch(() => ({}));
  }

  private async signedGet(url: string, accessToken: string): Promise<any> {
    const creds = bilibiliCredentials(this.env())!;
    const headers = bilibiliSignedHeaders({ clientId: creds.clientId, clientSecret: creds.clientSecret, accessToken, body: '' });
    const response = await this.fetchImpl()(url, { method: 'GET', headers });
    return response.json().catch(() => ({}));
  }

  private async uploadParts(uploadToken: string, bytes: Buffer): Promise<AdapterResult<null>> {
    let part = 1;
    for (let offset = 0; offset < bytes.length; offset += PART_SIZE) {
      const chunk = bytes.subarray(offset, Math.min(offset + PART_SIZE, bytes.length));
      const response = await this.fetchImpl()(`${PART_UPLOAD_URL}?upload_token=${encodeURIComponent(uploadToken)}&part_number=${part}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(chunk),
      });
      const json = await response.json().catch(() => ({})) as { code?: number };
      if (!response.ok || (json.code !== undefined && json.code !== 0)) {
        return { ok: false, errorCode: 'PART_UPLOAD_FAILED', retryable: true, humanMessage: '视频分片上传没有成功，请稍后重试。' };
      }
      part += 1;
    }
    return { ok: true, data: null };
  }

  private async uploadCover(coverUrl: string, accessToken: string, payload: PlatformPayload): Promise<string | undefined> {
    try {
      const bytes = payload.extra?.coverBytes instanceof Buffer ? payload.extra.coverBytes : await loadMediaBytes(coverUrl, this.deps);
      const creds = bilibiliCredentials(this.env())!;
      const headers = bilibiliSignedHeaders({ clientId: creds.clientId, clientSecret: creds.clientSecret, accessToken, body: '' });
      delete headers['Content-Type'];
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(bytes)]), filenameFromUrl(coverUrl, 'cover.jpg'));
      const response = await this.fetchImpl()(COVER_URL, { method: 'POST', headers, body: form });
      const json = await response.json().catch(() => ({})) as { code?: number; data?: { url?: string } };
      if (json.code === 0 && json.data?.url) return json.data.url;
    } catch (error) {
      this.logger.warn(`Bilibili cover upload skipped: ${error instanceof Error ? error.message : 'unknown'}`);
    }
    return undefined;
  }
}
