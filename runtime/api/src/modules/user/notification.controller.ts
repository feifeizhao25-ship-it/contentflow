import { Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: '当前用户的站内通知：提及、批注和待审核' })
  async list(@Request() req: any) {
    const rows = await this.prisma.userNotification.findMany({
      where: { user_id: req.user.id },
      orderBy: { created_at: 'desc' },
      take: 50,
    });
    return {
      unread: rows.filter((row) => !row.is_read).length,
      notifications: rows.map((row) => ({
        id: row.id,
        type: row.notification_type,
        title: row.title,
        content: row.content,
        read: row.is_read,
        createdAt: row.created_at,
      })),
    };
  }

  @Post(':id/read')
  @ApiOperation({ summary: '把一条通知标为已读' })
  async read(@Request() req: any, @Param('id') id: string) {
    const row = await this.prisma.userNotification.findFirst({ where: { id, user_id: req.user.id } });
    if (!row) return { updated: false };
    await this.prisma.userNotification.update({ where: { id }, data: { is_read: true, read_at: new Date() } });
    return { updated: true };
  }
}
