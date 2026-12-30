import { BadRequestException, Body, Controller, Get, NotFoundException, Optional, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { GrowthService } from './growth.service';
import { GrowthTrafficService } from './growth-traffic.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { HomeService } from '../home/home.service';
import { skillById } from './skills/catalog';
import { ResourceType, UsageService } from '../system/usage.service';
import { quotaExceededException } from '../../common/quota-error';
import { publicSignupSourceOptions } from './signup-source/signup-source';
import { CatalogReviewService } from '../catalog-review/catalog-review.service';
import { applyPublicSkillReview } from '../catalog-review/review-state';
import { routeSkills } from './skills/skill-router';
import { UtilityLedger } from './self-improve/utility';
import { join } from 'path';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('growth')
@Controller('growth')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class GrowthController {
  constructor(
    private readonly growthService: GrowthService,
    private readonly traffic: GrowthTrafficService,
    private readonly home: HomeService,
    private readonly usage: UsageService,
    @Optional() private readonly catalogReview?: CatalogReviewService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private async tenantPlan(tenantId: string | undefined): Promise<string> {
    if (!tenantId || !this.prisma) return 'free';
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: true } });
    return String(tenant?.plan ?? 'free');
  }

  @Get('plan')
  @ApiOperation({ summary: '获取增长计划' })
  async getPlan(@Request() req: any) {
    // GrowthGoal 上的字段是 user_id 不是 tenant_id
    const plan = await this.growthService.getGrowthPlan(req.user.id);
    // I-10：计划只有在用户设了目标时才变；把账号近 7 天的真实活动一并给出，计划页才随用户的操作变化。没有活动就是 0，不编。
    const signals = await this.home.signalsForUser(req.user.id);
    return { ...plan, activity_7d: { content_created: signals.content_7d, published: signals.published_7d, failed: signals.failed_7d, scheduled_upcoming: signals.scheduled_upcoming, connected_platforms: signals.platforms, materials: signals.materials } };
  }

  @Put('plan')
  @ApiOperation({ summary: '更新增长计划' })
  async updatePlan(@Request() req: any, @Body() body: any) {
    return this.growthService.updateGrowthPlan(req.user.id, body);
  }

  @Get('skills')
  @ApiOperation({ summary: '流量技能目录' })
  async listSkills() {
    const skills = this.traffic.listSkills();
    if (!this.catalogReview) return { skills };
    const approved = await this.catalogReview.approvedReviewDates('skill');
    return { skills: skills.map((skill) => applyPublicSkillReview(skill, approved.get(skill.id))) };
  }

  @Post('skills/route')
  @ApiOperation({ summary: '按意图、平台和效用分路由技能，并附带合规闸' })
  async routeSkill(@Request() req: any, @Body() body: { query?: string; platform?: string }) {
    const workspaceId = String((req.user as { tenantId?: string }).tenantId ?? '');
    const ledger = new UtilityLedger(join(process.cwd(), 'data', 'evolution', workspaceId || 'default'));
    return routeSkills({
      query: String(body?.query ?? ''),
      platform: body?.platform,
      plan: await this.tenantPlan(workspaceId),
      tenantId: workspaceId,
      ledger,
    });
  }

  @Post('skills/:id/draft')
  @ApiOperation({ summary: '生成技能草稿，不发布' })
  async draftSkill(@Request() req: any, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    const skill = skillById(id);
    if (!skill) throw new NotFoundException('未知技能');
    if (!skill.enabled || skill.status !== 'active') throw new BadRequestException('该技能尚未启用');
    if (skill.tier === 'vip') {
      const plan = await this.tenantPlan(String((req.user as { tenantId?: string }).tenantId ?? ''));
      if (!['creator', 'pro', 'team', 'enterprise', 'business'].includes(plan)) {
        throw new BadRequestException('该技能为付费版专属，升级后即可使用');
      }
    }
    // 平台改写草稿不调模型，但仍走同一套月度额度：超额不生成、不入账。
    const open = this.usage ? await this.usage.checkQuota(req.user.tenantId, ResourceType.TOKENS, 1) : false;
    if (!open) throw quotaExceededException();
    const input = body.input && typeof body.input === 'object' ? (body.input as Record<string, unknown>) : body;
    const drafted = this.traffic.draft(id, input);
    const gated = this.traffic.draft('cn-growth-compliance-gate', { text: drafted.body });
    if (gated.refused) return { ...gated, review_status: '已启用' as const };
    return {
      ...drafted,
      review_status: '已启用' as const,
      compliance_gate: '通过',
      compliance: drafted.compliance ?? gated.compliance,
    };
  }

  @Get('rag/status')
  @ApiOperation({ summary: '增长知识库开关状态' })
  ragStatus() {
    return this.traffic.ragStatus();
  }

  @Post('events')
  @ApiOperation({ summary: '记录漏斗事件' })
  async recordEvent(@Request() req: any, @Body() body: Record<string, unknown>) {
    try {
      return await this.traffic.recordForUser(req.user, body ?? {});
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '请求不正确');
    }
  }

  @Get('funnel')
  @ApiOperation({ summary: '当前工作区的流量到付费漏斗' })
  funnel(@Request() req: any) {
    return this.traffic.funnelForTenant(req.user.tenantId);
  }
}

@ApiTags('growth')
@Controller('growth')
export class GrowthPublicController {
  constructor(private readonly traffic: GrowthTrafficService) {}

  @Get('signup-source')
  @ApiOperation({ summary: '注册来源题是否开启及选项（公开，不含任何用户数据；国内版且 SIGNUP_SOURCE_ENABLED=true 才开启）' })
  signupSource() {
    return publicSignupSourceOptions();
  }

  @Post('visits')
  @ApiOperation({ summary: '记录官网访问。只收访客编号和来源，不收个人身份信息。' })
  recordVisit(@Body() body: Record<string, unknown>) {
    try {
      return this.traffic.recordPublicVisit(body ?? {});
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '请求不正确');
    }
  }
}
