import { BadRequestException, Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ComplianceService } from './compliance.service';
import { rewriteNativeTone, scoreNativeTone } from './native-tone';

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/native-tone')
export class NativeToneController {
  constructor(private readonly compliance: ComplianceService) {}

  @Post('rewrite')
  @ApiOperation({ summary: '按平台做去 AI 味重写，保留显式 AI 标识，不调用模型' })
  rewrite(@Body() body: { text?: string; platforms?: string[]; topic?: string; title?: string }) {
    if (this.compliance.isGlobal()) throw new BadRequestException('这一功能只在国内版提供');
    const text = String(body?.text ?? '').trim();
    if (!text) throw new BadRequestException('请先提供要重写的正文');
    this.compliance.guardRequest(text, body?.topic, body?.title);
    return rewriteNativeTone({
      text,
      platforms: Array.isArray(body?.platforms) ? body.platforms.map(String) : undefined,
      topic: typeof body?.topic === 'string' ? body.topic : undefined,
      title: typeof body?.title === 'string' ? body.title : undefined,
    });
  }

  @Post('score')
  @ApiOperation({ summary: '平台原生语感评分，返回中文分项与改进建议' })
  score(@Body() body: { text?: string; platform?: string }) {
    if (this.compliance.isGlobal()) throw new BadRequestException('这一功能只在国内版提供');
    const text = String(body?.text ?? '').trim();
    if (!text) throw new BadRequestException('请先提供要评分的正文');
    this.compliance.guardRequest(text);
    return scoreNativeTone(text, String(body?.platform || 'xhs'));
  }
}
