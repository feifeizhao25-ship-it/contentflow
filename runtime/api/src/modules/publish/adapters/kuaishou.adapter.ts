import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { decryptSecret, encryptSecret } from '../../developer/webhook-delivery';
import { PlatformAdapter, PlatformPayload, AdapterResult, PlatformCapabilities } from './adapter.interface';
import {
  asAdapterResult,
  filenameFromUrl,
  kuaishouCredentials,
  loadMediaBytes,
  type OfficialAdapterDeps,
} from './official-runtime';

const AUTHORIZE_URL = 'https://open.kuaishou.com/oauth2/authorize';
const TOKEN_URL = 'https://open.kuaishou.com/oauth2/access_token';
const REFRESH_URL = 'https://open.kuaishou.com/oauth2/refresh_token';
const START_UPLOAD_URL = 'https://open.kuaishou.com/openapi/photo/start_upload';
const PUBLISH_URL = 'https://open.kuaishou.com/openapi/photo/publish';
const INFO_URL = 'https://open.kuaishou.com/openapi/photo/info';
const DIRECT_LIMIT = 10 * 1024 * 1024;
const FRAGMENT_SIZE = 8 * 1024 * 1024;
const DIVERSION = /(微信|威信|加微|手机号|电话|加我|私信领取|https?:\/\/|www\.)/i;

interface TokenBundle {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  openId?: string;
}

/**
 * 快手企业开放平台视频发布适配器。
 * 凭证未配齐时安全降级，不影响人工确认与浏览器助手链路。
 */
@Injectable()
export class KuaishouAdapter implements PlatformAdapter {
  private readonly logger = new Logger(KuaishouAdapter.name);
  private deps: OfficialAdapterDeps = {};
  private readonly memoryTokens = new Map<string, TokenBundle>();

  platform = 'kuaishou';

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  useDeps(deps: OfficialAdapterDeps): this {
    this.deps = deps;
    return this;
  }

  get isLive(): boolean {
    return Boolean(kuaishouCredentials(this.env()));
  }

  async getCapabilities(_accountId: string): Promise<PlatformCapabilities> {
    return {
      publishLevel: 'L4',
      supports: { text: true, images: false, video: true, schedule: false, coverUpload: true, hashtags: true },
    };
  }

  async validate(payload: PlatformPayload): Promise<AdapterResult<null>> {
    if (!payload.title) return { ok: false, humanMessage: '请填写快手作品标题', errorCode: 'MISSING_TITLE' };
    if (!payload.mediaUrls?.length) return { ok: false, humanMessage: '快手发布需要视频文件', errorCode: 'MISSING_VIDEO' };
    if (!payload.coverUrl && !(payload.extra?.coverBytes instanceof Buffer)) {
      return { ok: false, humanMessage: '快手发布需要封面图', errorCode: 'MISSING_COVER' };
    }
    const diversion = this.diversionWarning(payload);
    if (diversion) return { ok: false, humanMessage: diversion, errorCode: 'DIVERSION_COPY' };
    return { ok: true, data: null };
  }

  authorizeUrl(state: string): AdapterResult<{ authUrl: string }> {
    const creds = kuaishouCredentials(this.env());
    if (!creds) return this.unconfigured();
    if (!creds.redirectUri) {
      return { ok: false, errorCode: 'MISSING_REDIRECT', retryable: false, humanMessage: '尚未配置授权回调地址，暂时无法发起授权。' };
    }
    const authUrl = `${AUTHORIZE_URL}?app_id=${encodeURIComponent(creds.appId)}&scope=${encodeURIComponent('user_info,user_video_publish,user_video_info')}&response_type=code&ua=pc&redirect_uri=${encodeURIComponent(creds.redirectUri)}&state=${encodeURIComponent(state)}`;
    return { ok: true, data: { authUrl } };
  }

  async exchangeAuthorizationCode(code: string): Promise<AdapterResult<TokenBundle>> {
    const creds = kuaishouCredentials(this.env());
    if (!creds) return this.unconfigured();
    const url = `${TOKEN_URL}?app_id=${encodeURIComponent(creds.appId)}&app_secret=${encodeURIComponent(creds.appSecret)}&code=${encodeURIComponent(code)}&grant_type=authorization_code`;
    return this.readToken(url);
  }

  async refreshAccessToken(refreshToken: string): Promise<AdapterResult<TokenBundle>> {
    const creds = kuaishouCredentials(this.env());
    if (!creds) return this.unconfigured();
    const url = `${REFRESH_URL}?app_id=${encodeURIComponent(creds.appId)}&app_secret=${encodeURIComponent(creds.appSecret)}&refresh_token=${encodeURIComponent(refreshToken)}&grant_type=refresh_token`;
    return this.readToken(url);
  }

  async uploadMedia(payload: PlatformPayload): Promise<AdapterResult<{ mediaRefs: { uploadToken: string; endpoint: string } }>> {
    if (!this.isLive) return this.unconfigured();
    const token = await this.resolveToken(payload);
    if (!token.ok || !token.data) return asAdapterResult(token);
    const creds = kuaishouCredentials(this.env())!;
    try {
      const start = await this.fetchImpl()(`${START_UPLOAD_URL}?access_token=${encodeURIComponent(token.data.accessToken)}&app_id=${encodeURIComponent(creds.appId)}`, { method: 'POST' });
      const started = await start.json().catch(() => ({})) as { result?: number; upload_token?: string; endpoint?: string };
      if (started.result !== 1 || !started.upload_token || !started.endpoint) {
        return { ok: false, errorCode: 'UPLOAD_INIT_FAILED', retryable: true, humanMessage: '视频上传初始化没有成功，请稍后重试。' };
      }
      const bytes = payload.extra?.videoBytes instanceof Buffer
        ? payload.extra.videoBytes
        : await loadMediaBytes(payload.mediaUrls![0], this.deps);
      const uploaded = bytes.length <= DIRECT_LIMIT
        ? await this.directUpload(started.endpoint, started.upload_token, bytes)
        : await this.fragmentUpload(started.endpoint, started.upload_token, bytes);
      if (!uploaded.ok) return asAdapterResult(uploaded);
      return { ok: true, data: { mediaRefs: { uploadToken: started.upload_token, endpoint: started.endpoint } } };
    } catch (error) {
      this.logger.warn(`Kuaishou upload failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return { ok: false, errorCode: 'UPLOAD_FAILED', retryable: true, humanMessage: '视频上传没有成功，请稍后重试。' };
    }
  }

  async createPost(payload: PlatformPayload): Promise<AdapterResult<{ externalId: string; status: string }>> {
    const valid = await this.validate(payload);
    if (!valid.ok) return asAdapterResult(valid);
    if (!this.isLive) return this.unconfigured();
    const token = await this.resolveToken(payload);
    if (!token.ok || !token.data) return asAdapterResult(token);
    const uploaded = payload.extra?.uploadToken
      ? { ok: true as const, data: { mediaRefs: { uploadToken: String(payload.extra.uploadToken), endpoint: String(payload.extra.endpoint || '') } } }
      : await this.uploadMedia(payload);
    if (!uploaded.ok || !uploaded.data) return asAdapterResult(uploaded);
    const creds = kuaishouCredentials(this.env())!;
    try {
      const coverBytes = payload.extra?.coverBytes instanceof Buffer
        ? payload.extra.coverBytes
        : await loadMediaBytes(String(payload.coverUrl), this.deps);
      const form = new FormData();
      form.append('caption', payload.title || '');
      form.append('cover', new Blob([new Uint8Array(coverBytes)]), filenameFromUrl(String(payload.coverUrl || ''), 'cover.jpg'));
      const response = await this.fetchImpl()(
        `${PUBLISH_URL}?access_token=${encodeURIComponent(token.data.accessToken)}&app_id=${encodeURIComponent(creds.appId)}&upload_token=${encodeURIComponent(uploaded.data.mediaRefs.uploadToken)}`,
        { method: 'POST', body: form },
      );
      const json = await response.json().catch(() => ({})) as { result?: number; video_info?: { photo_id?: string }; photo_id?: string };
      const photoId = String(json.video_info?.photo_id || json.photo_id || '');
      if (json.result !== 1 || !photoId) {
        return { ok: false, errorCode: 'PUBLISH_FAILED', retryable: true, humanMessage: '快手发布没有成功，请稍后重试。' };
      }
      return { ok: true, data: { externalId: photoId, status: 'submitted' }, humanMessage: '作品已提交，正在等待平台处理。' };
    } catch (error) {
      this.logger.warn(`Kuaishou publish failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return { ok: false, errorCode: 'PUBLISH_FAILED', retryable: true, humanMessage: '快手发布没有成功，请稍后重试。' };
    }
  }

  async queryStatus(accountId: string, externalId: string): Promise<AdapterResult<{ status: string }>> {
    if (!this.isLive) return this.unconfigured();
    const token = await this.resolveToken({ platform: 'kuaishou', contentId: '', extra: { accountId } });
    if (!token.ok || !token.data) return asAdapterResult(token);
    const creds = kuaishouCredentials(this.env())!;
    const response = await this.fetchImpl()(
      `${INFO_URL}?access_token=${encodeURIComponent(token.data.accessToken)}&app_id=${encodeURIComponent(creds.appId)}&photo_id=${encodeURIComponent(externalId)}`,
    );
    const json = await response.json().catch(() => ({})) as { result?: number; video_info?: { pending?: boolean } };
    if (json.result !== 1) {
      return { ok: false, errorCode: 'QUERY_FAILED', retryable: true, humanMessage: '作品状态暂时查不到，请稍后重试。' };
    }
    if (json.video_info?.pending) return { ok: true, data: { status: 'reviewing' }, humanMessage: '作品仍在处理中。' };
    return { ok: true, data: { status: 'published' }, humanMessage: '作品已可观看。' };
  }

  diversionWarning(payload: PlatformPayload): string | null {
    const text = `${payload.title || ''}\n${payload.body || ''}`;
    if (!DIVERSION.test(text)) return null;
    return '文案含有微信、手机号或外链等导流信息，请删除后再发布。';
  }

  private env(): NodeJS.ProcessEnv {
    return this.deps.env ?? process.env;
  }

  private fetchImpl(): typeof fetch {
    return this.deps.fetchImpl ?? fetch;
  }

  private unconfigured<T>(): AdapterResult<T> {
    return {
      ok: false,
      errorCode: 'OFFICIAL_API_UNCONFIGURED',
      retryable: false,
      humanMessage: '尚未配齐企业开放平台应用凭证，暂时不能走官方发布。请先用多端燕浏览器助手在创作者页填单，由你亲自发布。',
    };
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
    const account = await this.prisma.platformAccount.findFirst({ where: { id: accountId, platform: 'kuaishou' } });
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
      if (!refreshToken) return { ok: false, errorCode: 'TOKEN_EXPIRED', retryable: false, humanMessage: '授权已过期，请重新完成官方授权。' };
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
    const response = await this.fetchImpl()(url);
    const json = await response.json().catch(() => ({})) as {
      result?: number; access_token?: string; refresh_token?: string; expires_in?: number; open_id?: string;
    };
    if (json.result !== 1 || !json.access_token || !json.refresh_token) {
      return { ok: false, errorCode: 'OAUTH_FAILED', retryable: false, humanMessage: '授权换取凭证没有成功，请重新发起授权。' };
    }
    return {
      ok: true,
      data: {
        accessToken: json.access_token,
        refreshToken: json.refresh_token,
        expiresAt: Date.now() + Math.max(Number(json.expires_in || 3600), 60) * 1000,
        openId: json.open_id,
      },
    };
  }

  private uploadOrigin(endpoint: string): string {
    const host = endpoint.replace(/^https?:\/\//, '');
    return `http://${host}`;
  }

  private async directUpload(endpoint: string, uploadToken: string, bytes: Buffer): Promise<AdapterResult<null>> {
    const response = await this.fetchImpl()(`${this.uploadOrigin(endpoint)}/api/upload?upload_token=${encodeURIComponent(uploadToken)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: new Uint8Array(bytes),
    });
    const json = await response.json().catch(() => ({})) as { result?: number };
    if (json.result !== 1) return { ok: false, errorCode: 'UPLOAD_FAILED', retryable: true, humanMessage: '视频上传没有成功，请稍后重试。' };
    return { ok: true, data: null };
  }

  private async fragmentUpload(endpoint: string, uploadToken: string, bytes: Buffer): Promise<AdapterResult<null>> {
    let fragmentId = 0;
    for (let offset = 0; offset < bytes.length; offset += FRAGMENT_SIZE) {
      const chunk = bytes.subarray(offset, Math.min(offset + FRAGMENT_SIZE, bytes.length));
      const response = await this.fetchImpl()(
        `${this.uploadOrigin(endpoint)}/api/upload/fragment?upload_token=${encodeURIComponent(uploadToken)}&fragment_id=${fragmentId}`,
        { method: 'POST', headers: { 'Content-Type': 'video/mp4' }, body: new Uint8Array(chunk) },
      );
      const json = await response.json().catch(() => ({})) as { result?: number };
      if (json.result !== 1) return { ok: false, errorCode: 'PART_UPLOAD_FAILED', retryable: true, humanMessage: '视频分片上传没有成功，请稍后重试。' };
      fragmentId += 1;
    }
    const complete = await this.fetchImpl()(
      `${this.uploadOrigin(endpoint)}/api/upload/complete?upload_token=${encodeURIComponent(uploadToken)}&fragment_count=${fragmentId}`,
      { method: 'POST' },
    );
    const done = await complete.json().catch(() => ({})) as { result?: number };
    if (done.result !== 1) return { ok: false, errorCode: 'UPLOAD_COMPLETE_FAILED', retryable: true, humanMessage: '视频分片合并没有成功，请稍后重试。' };
    return { ok: true, data: null };
  }
}
