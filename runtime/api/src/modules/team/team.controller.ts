import { Controller, Get, Post, Delete, Param, Body, Query, UseGuards, Request, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TeamService } from './team.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateTeamInviteDto, TeamInviteTokenDto } from './dto/team-invite.dto';
import { sendOutbound } from './outbound-notify';
import { JwtService } from '@nestjs/jwt';

@ApiTags('team')
@Controller('team')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class TeamController {
  constructor(private readonly teamService: TeamService, private readonly jwt: JwtService) {}

  @Post('notifications/dispatch')
  @ApiOperation({ summary: '周报或审批提醒。未配置邮件/短信时不发送' })
  dispatchNotice(@Body() body: { kind?: 'weekly' | 'approval'; to?: string; optedOut?: boolean }) {
    return sendOutbound({
      channel: 'email',
      kind: body?.kind === 'approval' ? 'approval' : 'weekly',
      to: String(body?.to ?? ''),
    }, Boolean(body?.optedOut));
  }

  @Get('ops-dashboard')
  @ApiOperation({ summary: '团队 / MCN 运营看板，只汇总本工作区真实产出' })
  async opsDashboard(@Request() req: any) {
    return this.teamService.opsDashboard(req.user.tenantId);
  }

  @Get('board')
  @ApiOperation({ summary: '团队或个人工作空间产出看板，按 7 / 30 / 90 天汇总真实数字' })
  async outputBoard(@Request() req: any, @Query('days') days?: string) {
    return this.teamService.outputBoard(req.user.tenantId, days);
  }

  @Get('ops-dashboard.csv')
  @ApiOperation({ summary: '导出团队运营看板表格' })
  async opsDashboardCsv(@Request() req: any, @Res() res: Response) {
    const report = await this.teamService.opsDashboardCsv(req.user.tenantId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="team-ops.csv"; filename*=UTF-8\'\'%E5%9B%A2%E9%98%9F%E8%BF%90%E8%90%A5%E7%9C%8B%E6%9D%BF.csv');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(report.body);
  }

  @Get('members')
  @ApiOperation({ summary: '获取团队成员' })
  async getMembers(@Request() req: any) {
    return this.teamService.getMembers(req.user.tenantId);
  }

  @Get('activity')
  @ApiOperation({ summary: '团队动态' })
  async getActivity(@Request() req: any) {
    return this.teamService.getActivity(req.user.tenantId);
  }

  @Delete('members/:userId')
  @ApiOperation({ summary: '移除团队成员（所有者/管理员）' })
  async removeMember(@Request() req: any, @Param('userId') userId: string) {
    return this.teamService.removeMember(req.user.tenantId, req.user.id, userId);
  }

  @Post('members')
  @ApiOperation({ summary: '按邮箱创建团队邀请（不直接加入）' })
  async addMember(@Request() req: any, @Body() body: CreateTeamInviteDto) {
    return this.teamService.addMember(req.user.tenantId, req.user.id, body);
  }

  @Post('invites')
  @ApiOperation({ summary: '创建邮箱或链接邀请' })
  async createInvite(@Request() req: any, @Body() body: CreateTeamInviteDto) {
    return this.teamService.createInvite(req.user.tenantId, req.user.id, body);
  }

  @Get('invites')
  @ApiOperation({ summary: '列出本工作区的邀请' })
  async listInvites(@Request() req: any) {
    return this.teamService.listInvites(req.user.tenantId, req.user.id);
  }

  @Post('invites/:id/revoke')
  @ApiOperation({ summary: '撤销尚未使用的邀请' })
  async revokeInvite(@Request() req: any, @Param('id') id: string) {
    return this.teamService.revokeInvite(req.user.tenantId, req.user.id, id);
  }

  @Post('invites/accept')
  @ApiOperation({ summary: '接受邀请' })
  async acceptInvite(@Request() req: any, @Body() body: TeamInviteTokenDto) {
    const result = await this.teamService.acceptInvite(req.user.id, body.token);
    if (result && 'accepted' in result && result.accepted && result.tenantId && result.role) {
      const token = this.jwt.sign({
        sub: req.user.id,
        email: req.user.email,
        tenantId: result.tenantId,
        role: result.role,
      });
      return { ...result, token };
    }
    return result;
  }

  @Post('invites/decline')
  @ApiOperation({ summary: '拒绝邀请' })
  async declineInvite(@Request() req: any, @Body() body: TeamInviteTokenDto) {
    return this.teamService.declineInvite(req.user.id, body.token);
  }
}
