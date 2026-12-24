import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { resolveHotAdapter, type HotListResult } from './hot-source';

/**
 * 热点榜单：可替换的授权数据源适配器。
 * 配置（只读环境变量名，不硬编码地址/密钥）：
 *   HOT_PROVIDER_URL  数据服务基础地址（需持有平台数据授权的境内服务商签约后填写）
 *   HOT_PROVIDER_KEY  可选，Bearer 凭证（由部署环境注入，本代码不落库不回显）
 *   HOT_PROVIDER_NAME 可选，对外展示的数据来源名
 * 未配置时如实返回 available=false 与「待签约接入授权热点源」，绝不编造热点与热度。
 * 服务商返回约定：GET {URL}/hot?platform=&category= -> { topics: [{id,topic,heat,platform,source,fetchedAt}] }
 */
@Injectable()
export class HotService {
  private readonly logger = new Logger(HotService.name);
  private readonly fetchFn: typeof fetch;
  constructor(
    private readonly prisma?: PrismaService,
    @Optional() @Inject('HOT_FETCH') fetchFn?: typeof fetch,
  ) {
    this.fetchFn = fetchFn ?? fetch;
  }

  adapterStatus() {
    const adapter = resolveHotAdapter(process.env, this.fetchFn, (message) => this.logger.warn(message));
    return {
      adapter: adapter.id,
      configured: adapter.isConfigured(),
      source: adapter.isConfigured() ? adapter.displayName() : null,
      message: adapter.isConfigured() ? '已接入授权热点源' : '待签约接入授权热点源',
    };
  }

  async getHotList(platform = 'xhs', category?: string): Promise<HotListResult> {
    const adapter = resolveHotAdapter(process.env, this.fetchFn, (message) => this.logger.warn(message));
    return adapter.fetchTopics(platform || 'xhs', category);
  }
}
