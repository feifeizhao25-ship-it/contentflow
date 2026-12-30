import { Injectable, Logger } from '@nestjs/common';
import { PlatformAdapter, PlatformPayload, AdapterResult, PlatformCapabilities } from './adapter.interface';
import { baijiahaoCredentials, looksLikeVideoUrl, type OfficialAdapterDeps } from './official-runtime';

const PUBLISH_URL = 'https://baijiahao.baidu.com/builderinner/open/resource/article/publish';
const STATUS_URL = 'https://baijiahao.baidu.com/builderinner/open/resource/query/status';
const WITHDRAW_URL = 'https://baijiahao.baidu.com/builderinner/open/resource/article/withdraw';

/**
 * 百家号官方图文推送适配器。
 * 纯视频或官方图文接口不支持的形态，引导改用多端燕浏览器助手。
 */
@Injectable()
export class BaijiahaoAdapter implements PlatformAdapter {
  private readonly logger = new Logger(BaijiahaoAdapter.name);
  private deps: OfficialAdapterDeps = {};

  platform = 'baijiahao';

  useDeps(deps: OfficialAdapterDeps): this {
    this.deps = deps;
    return this;
  }

  get isLive(): boolean {
    return Boolean(baijiahaoCredentials(this.env()));
  }

  async getCapabilities(_accountId: string): Promise<PlatformCapabilities> {
    return {
      publishLevel: 'L5',
      supports: { text: true, images: true, video: false, schedule: false, coverUpload: true, hashtags: false },
    };
  }

  async validate(payload: PlatformPayload): Promise<AdapterResult<null>> {
    if (this.needsBrowserHelper(payload)) {
      return {
        ok: false,
        errorCode: 'USE_BROWSER_HELPER',
        retryable: false,
        humanMessage: '百家号官方图文接口不支持纯视频或这类富媒体，请改用多端燕浏览器助手发布。',
      };
    }
    const title = String(payload.title || '').trim();
    if (!title) return { ok: false, humanMessage: '请填写文章标题', errorCode: 'MISSING_TITLE' };
    if (title.length < 8 || title.length > 40) {
      return { ok: false, humanMessage: '百家号标题需在八到四十个字以内', errorCode: 'TITLE_LENGTH' };
    }
    const body = String(payload.bodyHtml || payload.body || '').trim();
    if (!body) return { ok: false, humanMessage: '请填写文章正文', errorCode: 'MISSING_BODY' };
    return { ok: true, data: null };
  }

  async createPost(payload: PlatformPayload): Promise<AdapterResult<{ externalId: string; status: string }>> {
    const valid = await this.validate(payload);
    if (!valid.ok) return { ok: false, errorCode: valid.errorCode, retryable: valid.retryable, humanMessage: valid.humanMessage };
    const creds = baijiahaoCredentials(this.env());
    if (!creds) return this.unconfigured();
    const originUrl = String(payload.extra?.originUrl || creds.originUrl || '').trim();
    if (!originUrl) {
      return { ok: false, errorCode: 'MISSING_ORIGIN', retryable: false, humanMessage: '尚未配置原文地址，暂时不能推送图文。' };
    }
    const cover = payload.coverUrl ? JSON.stringify([{ src: payload.coverUrl }]) : '[]';
    const content = String(payload.bodyHtml || payload.body || '');
    try {
      const response = await this.fetchImpl()(PUBLISH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app_id: creds.appId,
          app_token: creds.appToken,
          title: payload.title,
          content,
          origin_url: originUrl,
          cover_images: cover,
          is_original: Number(payload.extra?.isOriginal ?? 1),
        }),
      });
      const json = await response.json().catch(() => ({})) as { errno?: number; data?: { article_id?: string } };
      const articleId = String(json.data?.article_id || '');
      if (json.errno !== 0 || !articleId) {
        return { ok: false, errorCode: 'PUBLISH_FAILED', retryable: true, humanMessage: '百家号图文推送没有成功，请稍后重试。' };
      }
      return { ok: true, data: { externalId: articleId, status: 'submitted' }, humanMessage: '图文已提交，正在等待审核。' };
    } catch (error) {
      this.logger.warn(`Baijiahao publish failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return { ok: false, errorCode: 'PUBLISH_FAILED', retryable: true, humanMessage: '百家号图文推送没有成功，请稍后重试。' };
    }
  }

  async queryStatus(_accountId: string, externalId: string): Promise<AdapterResult<{ status: string }>> {
    const creds = baijiahaoCredentials(this.env());
    if (!creds) return this.unconfigured();
    const response = await this.fetchImpl()(STATUS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: creds.appId, app_token: creds.appToken, article_id: externalId }),
    });
    const json = await response.json().catch(() => ({})) as { errno?: number; data?: Record<string, { status?: string; collection?: string }> };
    if (json.errno !== 0) {
      return { ok: false, errorCode: 'QUERY_FAILED', retryable: true, humanMessage: '文章状态暂时查不到，请稍后重试。' };
    }
    const row = json.data?.[externalId] || Object.values(json.data || {})[0] || {};
    const collection = String(row.collection || row.status || '');
    if (collection === 'publish' || collection === 'published') {
      return { ok: true, data: { status: 'published' }, humanMessage: '文章已发布。' };
    }
    if (collection === 'withdraw') return { ok: true, data: { status: 'withdrawn' }, humanMessage: '文章已撤回。' };
    if (collection === 'rejected') return { ok: true, data: { status: 'rejected' }, humanMessage: '文章未通过审核。' };
    return { ok: true, data: { status: 'reviewing' }, humanMessage: '文章仍在审核中。' };
  }

  async withdraw(articleId: string): Promise<AdapterResult<{ articleId: string }>> {
    const creds = baijiahaoCredentials(this.env());
    if (!creds) return this.unconfigured();
    const response = await this.fetchImpl()(WITHDRAW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: creds.appId, app_token: creds.appToken, article_id: articleId }),
    });
    const json = await response.json().catch(() => ({})) as { errno?: number; data?: { article_id?: string } };
    if (json.errno !== 0) {
      return { ok: false, errorCode: 'WITHDRAW_FAILED', retryable: false, humanMessage: '文章撤回没有成功，请确认文章已发布后再试。' };
    }
    return { ok: true, data: { articleId: String(json.data?.article_id || articleId) }, humanMessage: '文章已撤回。' };
  }

  needsBrowserHelper(payload: PlatformPayload): boolean {
    const media = payload.mediaUrls || [];
    if (media.some((url) => looksLikeVideoUrl(url))) return true;
    if (payload.extra?.contentType === 'video' || payload.extra?.richMedia === true) return true;
    const html = String(payload.bodyHtml || '');
    if (/<video[\s>]/i.test(html) || /<audio[\s>]/i.test(html)) return true;
    return false;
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
      humanMessage: '尚未配齐百家号应用凭证，暂时不能走官方图文推送。请先用多端燕浏览器助手在百家号后台填单。',
    };
  }
}
