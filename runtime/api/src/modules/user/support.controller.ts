import { BadRequestException, Body, Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';

function configuredContact(name: string, pattern: RegExp): string | null {
  const value = String(process.env[name] ?? '').trim();
  if (!value || !pattern.test(value)) return null;
  return value;
}

@ApiTags('support')
@Controller('support')
export class SupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('contact')
  @ApiOperation({ summary: '举报联系方式。没配置就不返回号码或邮箱' })
  contact() {
    return {
      email: configuredContact('SUPPORT_CONTACT_EMAIL', /^[^\s@]+@[^\s@]+\.[^\s@]+$/),
      phone: configuredContact('SUPPORT_CONTACT_PHONE', /^[0-9+\-]{5,20}$/),
    };
  }

  @Post('reports')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '保存一条举报或投诉' })
  async report(@Request() req: any, @Body() body: { category?: string; text?: string }) {
    const text = String(body?.text ?? '').trim().slice(0, 2000);
    if (text.length < 4) throw new BadRequestException('请写下要投诉的内容');
    const category = ['内容', '账号', '其他'].includes(String(body?.category)) ? String(body?.category) : '其他';
    await this.prisma.activityLog.create({
      data: {
        tenant_id: req.user.tenantId,
        user_id: req.user.id,
        action: 'support.report',
        resource_type: 'support_report',
        details: { category, text },
      },
    });
    return { stored: true };
  }
}
