import { ForbiddenException, HttpException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { isRealNameRequiredForPublish } from '../auth/real-name/real-name.verifier';
import { PUBLISH_MONTHLY_QUOTA_MESSAGE } from '../../common/quota-error';
import { TenantService } from '../tenant/tenant.service';
import {
  WechatOpenPlatform,
  realNamePublishBlock,
  type StoredWechatAccount,
  type UpsertWechatAccount,
  type WechatFail,
  type WechatOpenPorts,
  type WechatRedis,
} from './wechat-open.platform';

@Injectable()
export class WechatOpenService {
  readonly platform: WechatOpenPlatform;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantService,
    @Inject('REDIS_CLIENT') redis: WechatRedis,
  ) {
    this.platform = new WechatOpenPlatform(this.ports(redis));
  }

  connectionStatus(tenantId: string) {
    return this.platform.connectionStatus(tenantId);
  }

  createAuthUrl(tenantId: string, userId: string) {
    return this.platform.createAuthUrl(tenantId, userId);
  }

  bindAccount(tenantId: string, userId: string, authCode: string, state: string) {
    return this.platform.bindAccount(tenantId, userId, authCode, state);
  }

  bindCredentials(tenantId: string, userId: string, appId: string, appSecret: string, nickname?: string) {
    return this.platform.bindCredentials(tenantId, userId, appId, appSecret, nickname);
  }

  unbindAccount(tenantId: string, id: string) {
    return this.platform.unbindAccount(tenantId, id);
  }

  async saveDraft(tenantId: string, userId: string, input: { contentId: string; accountId?: string; riskAcknowledged?: boolean }) {
    await this.assertRealName(userId);
    return this.platform.saveDraft({ tenantId, userId, ...input });
  }

  async confirmPublish(tenantId: string, userId: string, input: { contentId: string; accountId?: string; mediaId?: string; confirmed?: boolean; riskAcknowledged?: boolean }) {
    await this.assertRealName(userId);
    return this.platform.confirmPublish({ tenantId, userId, ...input });
  }

  verifyUrl(query: { timestamp?: string; nonce?: string; echostr?: string; signature?: string; msgSignature?: string }) {
    return this.platform.verifyUrl(query);
  }

  receivePush(input: { timestamp?: string; nonce?: string; msgSignature?: string; raw?: string; body?: unknown }) {
    return this.platform.receivePush(input);
  }

  receiveCallback(input: { timestamp?: string; nonce?: string; msgSignature?: string; raw?: string; body?: unknown }) {
    return this.platform.receiveCallback(input);
  }

  private async assertRealName(userId: string): Promise<void> {
    if (!isRealNameRequiredForPublish(process.env.REAL_NAME_REQUIRED_FOR_PUBLISH)) return;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, phone_verified: true, real_name_verified: true },
    });
    const message = realNamePublishBlock(user, true);
    if (message) throw new ForbiddenException(message);
  }

  private ports(redis: WechatRedis): WechatOpenPorts {
    return {
      env: process.env,
      redis,
      fetchImpl: globalThis.fetch.bind(globalThis),
      now: () => Date.now(),
      loadTicketCipher: async () => {
        const row = await this.prisma.wechatOpenComponentTicket.findUnique({ where: { id: 'default' } });
        return row?.verify_ticket_encrypted ?? null;
      },
      saveTicketCipher: async (cipher) => {
        await this.prisma.wechatOpenComponentTicket.upsert({
          where: { id: 'default' },
          create: { id: 'default', verify_ticket_encrypted: cipher },
          update: { verify_ticket_encrypted: cipher },
        });
      },
      listAccounts: (tenantId) => this.prisma.platformAccount.findMany({
        where: { tenant_id: tenantId, platform: 'wechat_mp', status: { not: 'deleted' } },
        orderBy: { updated_at: 'desc' },
      }).then((rows) => rows.map(toStored)),
      findAccount: async (tenantId, id) => {
        const row = await this.prisma.platformAccount.findFirst({ where: { id, tenant_id: tenantId, platform: 'wechat_mp' } });
        return row ? toStored(row) : null;
      },
      findAccountByAppId: async (tenantId, appId) => {
        const row = await this.prisma.platformAccount.findFirst({
          where: { tenant_id: tenantId, platform: 'wechat_mp', platform_account_id: appId },
        });
        return row ? toStored(row) : null;
      },
      upsertAccount: (input) => this.upsert(input),
      unbindAccount: async (tenantId, id) => {
        const row = await this.prisma.platformAccount.findFirst({ where: { id, tenant_id: tenantId, platform: 'wechat_mp' } });
        if (!row) return false;
        await this.prisma.platformAccount.update({
          where: { id },
          data: {
            status: 'deleted',
            auth_data_encrypted: null,
            auth_refresh_token_encrypted: null,
            auth_expires_at: null,
          },
        });
        return true;
      },
      findContent: async (tenantId, contentId) => {
        const row = await this.prisma.content.findFirst({
          where: { id: contentId, tenant_id: tenantId },
          select: { id: true, title: true, body: true, body_html: true, cover_url: true, status: true, source: true },
        });
        if (!row) return null;
        return {
          id: row.id,
          title: row.title ?? '',
          body: row.body ?? '',
          bodyHtml: row.body_html ?? '',
          coverUrl: row.cover_url,
          status: row.status,
          source: row.source,
        };
      },
      recordTask: async (input) => {
        await this.prisma.publishTask.create({
          data: {
            tenant_id: input.tenantId,
            content_id: input.contentId,
            platform_account_id: input.accountId,
            created_by: input.userId || null,
            publish_type: 'wechat_mp',
            status: input.status,
            platform_post_id: input.publishId ?? input.mediaId ?? null,
            error_message: input.errorMessage ?? null,
            error_details: input.mediaId ? { mediaId: input.mediaId, stage: input.status, pushedAt: new Date().toISOString() } : undefined,
            completed_at: input.status === 'published' || input.status === 'wechat_draft' ? new Date() : null,
          },
        });
      },
      assertCanBind: (tenantId) => this.bindQuota(tenantId),
      checkPublishQuota: async (tenantId) => {
        if (await this.tenant.checkQuota(tenantId, 'publish', 1)) return { ok: true };
        return { ok: false, message: PUBLISH_MONTHLY_QUOTA_MESSAGE };
      },
      recordPublish: (tenantId) => this.tenant.incrementUsage(tenantId, 'publish', 1),
    };
  }

  private async upsert(input: UpsertWechatAccount): Promise<StoredWechatAccount> {
    const data = {
      account_name: input.nickname,
      account_nickname: input.nickname,
      avatar_url: input.avatarUrl,
      account_type: input.accountType,
      auth_type: input.authType || 'wechat_open_oauth',
      auth_data_encrypted: input.accessCipher,
      auth_refresh_token_encrypted: input.refreshCipher,
      auth_expires_at: new Date(input.expiresAt),
      status: 'active',
      error_message: null,
      ...(input.userId ? { created_by: input.userId } : {}),
    };
    const row = await this.prisma.platformAccount.upsert({
      where: {
        tenant_id_platform_platform_account_id: {
          tenant_id: input.tenantId,
          platform: 'wechat_mp',
          platform_account_id: input.authorizerAppId,
        },
      },
      create: {
        tenant_id: input.tenantId,
        platform: 'wechat_mp',
        platform_account_id: input.authorizerAppId,
        ...data,
      },
      update: data,
    });
    return toStored(row);
  }

  private async bindQuota(tenantId: string): Promise<{ ok: true } | WechatFail> {
    try {
      await this.tenant.assertCanBindAccount(tenantId);
      return { ok: true };
    } catch (error) {
      if (error instanceof HttpException) {
        const body = error.getResponse();
        const message = typeof body === 'string' ? body : (body as { message?: string }).message;
        if (typeof message === 'string' && /[\u3400-\u9fff]/.test(message)) return { ok: false, message };
      }
      return { ok: false, message: '当前套餐的平台账号名额已满，请先解绑不用的账号或升级套餐。' };
    }
  }
}

function toStored(row: {
  id: string;
  tenant_id: string;
  platform_account_id: string | null;
  account_nickname: string | null;
  account_name: string | null;
  avatar_url: string | null;
  account_type: string | null;
  status: string;
  auth_data_encrypted: string | null;
  auth_refresh_token_encrypted: string | null;
  auth_expires_at: Date | null;
  auth_type?: string | null;
}): StoredWechatAccount {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    authorizerAppId: row.platform_account_id ?? '',
    nickname: row.account_nickname || row.account_name || '',
    avatarUrl: row.avatar_url,
    accountType: row.account_type,
    status: row.status,
    accessCipher: row.auth_data_encrypted,
    refreshCipher: row.auth_refresh_token_encrypted,
    expiresAt: row.auth_expires_at ? row.auth_expires_at.getTime() : null,
    authType: row.auth_type ?? null,
  };
}
