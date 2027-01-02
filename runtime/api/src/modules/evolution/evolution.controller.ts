import { Body, Controller, Delete, Get, Headers, Post, Query } from '@nestjs/common';
import { SelfEvolutionSchedulerService } from './self-evolution.scheduler';
import { VipMemoryService } from './vip-memory.service';

@Controller('api/v1')
export class EvolutionController {
  constructor(
    private readonly scheduler: SelfEvolutionSchedulerService,
    private readonly vipMemory: VipMemoryService,
  ) {}

  @Get('evolution/status')
  getEvolutionStatus() {
    return this.scheduler.status();
  }

  @Post('vip/memory')
  addVipMemory(
    @Body() body: { user_id: string; category?: string; content: string; tags?: string[] },
    @Headers('x-user-tier') tier?: string,
  ) {
    return this.vipMemory.addMemory({
      userId: body.user_id,
      tier,
      category: body.category || 'brand_persona',
      content: body.content,
      tags: body.tags,
    });
  }

  @Get('vip/memory')
  listVipMemory(
    @Query('user_id') userId: string,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Headers('x-user-tier') tier?: string,
  ) {
    const items = this.vipMemory.searchMemories({ userId, tier, query: q, category });
    return { items, count: items.length };
  }

  @Get('vip/memory/export')
  exportVipMemory(@Query('user_id') userId: string, @Headers('x-user-tier') tier?: string) {
    return this.vipMemory.exportMemories(userId, tier);
  }

  @Delete('vip/memory')
  forgetVipMemory(@Query('user_id') userId: string, @Headers('x-user-tier') tier?: string) {
    return { deleted: this.vipMemory.forgetAll(userId, tier) };
  }
}
