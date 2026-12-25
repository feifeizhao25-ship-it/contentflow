import { Body, Controller, Get, Post, Query, UseGuards, Request, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { normalizeLang } from './own-data-overview';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { suggestPublishHour } from './publish-time';
import { ENGAGEMENT_CSV_DISPOSITION, engagementCsvTemplate } from './csv-template';

@ApiTags('analytics')
@Controller('analytics')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: '数据分析页：本周 / 本月的发布任务、失败原因、AI 生成与采纳（只含自有数据）' })
  async getOverview(@Request() req: any, @Query('lang') lang?: string) {
    // lang=en：国际版客户端，失败原因 / AI 类型名 / 互动数据说明改为英文；默认中文
    // 国际版（MARKET_REGION=global）没带 lang 时也按英文返回：中文的类型名会被「必须英文」闸门拦成 502（I-02）
    const effective = lang ?? (process.env.MARKET_REGION === 'global' ? 'en' : undefined);
    return this.analyticsService.getOverview(req.user.tenantId, Date.now(), normalizeLang(effective));
  }

  @Get('weekly-report.xlsx')
  @ApiOperation({ summary: '导出本工作区本周报告（xlsx，只含已保存的自有数据）' })
  async weeklyReport(@Request() req: any, @Res() res: Response, @Query('lang') lang?: string) {
    const effective = lang ?? (process.env.MARKET_REGION === 'global' ? 'en' : undefined);
    const report = await this.analyticsService.weeklyWorkbook(req.user.tenantId, Date.now(), normalizeLang(effective));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="weekly-report.xlsx"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Truncated', report.truncated ? '1' : '0');
    res.status(200).send(report.body);
  }

  @Get('weekly-report.docx')
  @ApiOperation({ summary: '导出本工作区上一完整周报告（docx，字段与表格相同）' })
  async weeklyDocx(@Request() req: any, @Res() res: Response, @Query('lang') lang?: string) {
    const effective = lang ?? (process.env.MARKET_REGION === 'global' ? 'en' : undefined);
    const report = await this.analyticsService.weeklyDocx(req.user.tenantId, Date.now(), normalizeLang(effective));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', 'attachment; filename="weekly-report.docx"');
    res.status(200).send(report.body);
  }

  @Get('weekly-report.pdf')
  @ApiOperation({ summary: '导出本工作区本周报告（PDF，字段与 xlsx 相同，只含已保存的自有数据）' })
  async weeklyReportPdf(@Request() req: any, @Res() res: Response, @Query('lang') lang?: string) {
    const effective = lang ?? (process.env.MARKET_REGION === 'global' ? 'en' : undefined);
    const report = await this.analyticsService.weeklyPdf(req.user.tenantId, Date.now(), normalizeLang(effective));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="weekly-report.pdf"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Truncated', report.truncated ? '1' : '0');
    res.status(200).send(report.body);
  }

  @Get('publish-time')
  @ApiOperation({ summary: '发布时间建议。样本不足 20 条时不给建议' })
  async publishTime(@Request() req: any) {
    const overview = await this.analyticsService.getOverview(req.user.tenantId);
    const samples = (overview.userEngagement.rows as Array<{ views: number; saves: number; recordedAt?: string | null }>).map((row) => ({
      hour: Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' }).format(new Date(row.recordedAt || Date.now()))),
      views: row.views,
      saves: row.saves,
    }));
    return suggestPublishHour(samples);
  }

  @Post('engagement')
  @ApiOperation({ summary: '回填已发布任务的互动数据，来源记为用户填写' })
  recordEngagement(@Request() req: any, @Body() body: { taskId?: string; views?: number; likes?: number; comments?: number; saves?: number; shares?: number; followers?: number; completionRate?: number }) {
    return this.analyticsService.recordUserEngagement(req.user.tenantId, String(body?.taskId ?? ''), body ?? {}, req.user.sub);
  }

  @Post('engagement/import-csv')
  @ApiOperation({ summary: '批量导入已发布任务的真实互动指标' })
  importCsv(@Request() req: any, @Body() body: { csv?: string }) {
    return this.analyticsService.importEngagementCsv(req.user.tenantId, body?.csv, req.user.sub);
  }

  @Get('engagement/csv-template')
  @ApiOperation({ summary: '下载数据回流标准表格模板，不含任何示例数字' })
  csvTemplate(@Res() res: Response) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', ENGAGEMENT_CSV_DISPOSITION);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(`\uFEFF${engagementCsvTemplate()}`);
  }

  @Get('return-guide')
  @ApiOperation({ summary: '数据回流向导：表格导入、浏览器助手与公众号配置状态' })
  returnGuide() {
    return this.analyticsService.returnGuide();
  }

  @Get('roi')
  @ApiOperation({ summary: '跨平台回流看板。没有真实数据时返回空态' })
  roi(@Request() req: any) {
    return this.analyticsService.roiBoard(req.user.tenantId);
  }

  @Get('next-topics')
  @ApiOperation({ summary: '基于真实回流数据的下一篇选题建议' })
  nextTopics(@Request() req: any) {
    return this.analyticsService.nextTopics(req.user.tenantId);
  }

  @Post('next-topics/deep')
  @ApiOperation({ summary: '用户主动要求时，才用模型整理更深的选题策略' })
  nextTopicsDeep(@Request() req: any) {
    return this.analyticsService.nextTopicsDeep(req.user.tenantId);
  }

  @Get('review-loop')
  @ApiOperation({ summary: '导入后的数据复盘：高表现、弱表现、时段与下一篇选题' })
  reviewLoop(@Request() req: any) {
    return this.analyticsService.reviewLoop(req.user.tenantId);
  }

  @Post('exports/import')
  @ApiOperation({ summary: '上传平台后台导出的 csv / xls / xlsx 并自动识别平台与表头' })
  importExport(@Request() req: any, @Body() body: { filename?: string; contentBase64?: string; platformHint?: string }) {
    return this.analyticsService.importPlatformExport(req.user.tenantId, body ?? {}, req.user.sub);
  }

  @Get('dashboard')
  @ApiOperation({ summary: '获取数据看板' })
  async getDashboard(@Request() req: any, @Query('start') start?: string, @Query('end') end?: string) {
    return this.analyticsService.getDashboard(req.user.tenantId, {
      start: start ? new Date(start) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      end: end ? new Date(end) : new Date(),
    });
  }
}
