import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { TenantService } from '../tenant/tenant.service';
import { encryptSecret } from '../developer/webhook-delivery';
import { BilibiliAdapter } from '../publish/adapters/bilibili.adapter';
import { KuaishouAdapter } from '../publish/adapters/kuaishou.adapter';
import { BaijiahaoAdapter } from '../publish/adapters/baijiahao.adapter';
import { officialChannelStatus } from '../publish/adapters/official-runtime';
import { PLATFORM_NAMES } from './account.service';

const STATE_TTL = 600;

@Injectable()
export class OfficialOauthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly tenantService: TenantService,
    private readonly bilibili: BilibiliAdapter,
    private readonly kuaishou: KuaishouAdapter,
    private readonly baijiahao: BaijiahaoAdapter,
  ) {}

  channelStatus() {
    return officialChannelStatus();
  }

  async createAuthUrl(platform: string, tenantId: string, userId: string): Promise<{ auth_url: string }> {
    const name = PLATFORM_NAMES[platform];
    if (!name) throw new BadRequestException('不支持的平台');
    await this.tenantService.assertCanBindAccount(tenantId);
    if (platform === 'baijiahao') {
      if (!this.baijiahao.isLive) {
        throw new ServiceUnavailableException('百家号官方图文推送尚未配齐应用凭证。配好之前请用多端燕浏览器助手在百家号后台填单。');
      }
      throw new BadRequestException('百家号使用应用凭证推送图文，无需扫码授权。请在发布渠道页确认官方接口状态。');
    }
    const adapter = platform === 'bilibili' ? this.bilibili : platform === 'kuaishou' ? this.kuaishou : null;
    if (!adapter) {
      throw new ServiceUnavailableException(`${name}开放平台授权尚未开通：需要已认证的开放平台应用与授权回调，开通前无法绑定账号`);
    }
    if (!adapter.isLive) {
      throw new ServiceUnavailableException(`${name}官方接口待配置凭证。配好之前请用多端燕浏览器助手合规填单，由你亲自发布。`);
    }
    const state = randomBytes(16).toString('hex');
    await this.cache.set(`oauth:${platform}:${state}`, JSON.stringify({ tenantId, userId, platform }), STATE_TTL);
    const built = adapter.authorizeUrl(state);
    if (!built.ok || !built.data?.authUrl) {
      throw new ServiceUnavailableException(built.humanMessage || `${name}授权地址暂时无法生成`);
    }
    return { auth_url: built.data.authUrl };
  }

  async finishCallback(platform: string, code: string, state: string): Promise<{ redirect: string }> {
    if (platform !== 'bilibili' && platform !== 'kuaishou') throw new BadRequestException('不支持的平台');
    if (!code || !state) throw new BadRequestException('授权结果不完整，请重新发起授权');
    const raw = await this.cache.get(`oauth:${platform}:${state}`);
    await this.cache.del(`oauth:${platform}:${state}`);
    if (!raw) throw new BadRequestException('授权已过期，请重新发起授权');
    const saved = JSON.parse(raw) as { tenantId: string; userId: string };
    const adapter = platform === 'bilibili' ? this.bilibili : this.kuaishou;
    const token = await adapter.exchangeAuthorizationCode(code);
    if (!token.ok || !token.data) throw new BadRequestException(token.humanMessage || '授权换取凭证没有成功，请重新发起授权');
    let cipher: string;
    let refreshCipher: string;
    try {
      cipher = encryptSecret(token.data.accessToken);
      refreshCipher = encryptSecret(token.data.refreshToken);
    } catch {
      throw new ServiceUnavailableException('授权保存通道未就绪，请联系管理员配置加密密钥后再绑定');
    }
    const openId = 'openId' in token.data ? String((token.data as { openId?: string }).openId || '') : '';
    await this.prisma.platformAccount.create({
      data: {
        tenant_id: saved.tenantId,
        created_by: saved.userId,
        platform,
        auth_type: 'oauth',
        auth_data_encrypted: cipher,
        auth_refresh_token_encrypted: refreshCipher,
        auth_expires_at: new Date(token.data.expiresAt),
        platform_account_id: openId || null,
        account_name: PLATFORM_NAMES[platform],
        status: 'active',
      },
    });
    const web = String(process.env.CN_WEB_ORIGIN || process.env.CORS_ORIGIN || '').split(',')[0].trim() || '/';
    return { redirect: `${web.replace(/\/$/, '')}/accounts?bound=${encodeURIComponent(platform)}` };
  }
}
