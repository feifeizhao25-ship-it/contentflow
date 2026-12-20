import { Body, Controller, Delete, Get, Param, Post, Put, Query, Request, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ComplianceCenterService } from './compliance-center.service';

@ApiTags('compliance-center')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('compliance-center')
export class ComplianceCenterController {
  constructor(private readonly center: ComplianceCenterService) {}

  @Get('packs')
  packs() {
    return this.center.packs();
  }

  @Get('pack')
  current(@Request() req: { user: { tenantId: string } }) {
    return this.center.currentPack(req.user.tenantId);
  }

  @Put('pack')
  setPack(@Request() req: { user: { tenantId: string } }, @Body() body: { packId?: string }) {
    return this.center.setPack(req.user.tenantId, body?.packId);
  }

  @Get('words')
  words(@Request() req: { user: { tenantId: string } }) {
    return this.center.listWords(req.user.tenantId);
  }

  @Post('words')
  saveWord(@Request() req: { user: { tenantId: string } }, @Body() body: { id?: string; word?: string; category?: string; replacement?: string }) {
    return this.center.saveWord(req.user.tenantId, body ?? {});
  }

  @Delete('words/:id')
  deleteWord(@Request() req: { user: { tenantId: string } }, @Param('id') id: string) {
    return this.center.deleteWord(req.user.tenantId, id);
  }

  @Post('rewrite-preview')
  preview(@Request() req: { user: { tenantId: string } }, @Body() body: { text?: string }) {
    return this.center.rewritePreview(req.user.tenantId, body?.text);
  }

  @Get('archives')
  archives(
    @Request() req: { user: { tenantId: string } },
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('platform') platform?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.center.archives(req.user.tenantId, { from, to, platform, status, q });
  }

  @Get('archives/export')
  async exportArchive(
    @Request() req: { user: { tenantId: string } },
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('platform') platform?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    const payload = await this.center.exportArchive(req.user.tenantId, { from, to, platform, status, q });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="compliance-archive.json"');
    res.status(200).send(JSON.stringify(payload, null, 2));
  }
}
