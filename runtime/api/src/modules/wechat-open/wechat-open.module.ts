import { Module } from '@nestjs/common';
import { TenantModule } from '../tenant/tenant.module';
import { WechatOpenController } from './wechat-open.controller';
import { WechatOpenEventController } from './wechat-open.event.controller';
import { WechatOpenService } from './wechat-open.service';

@Module({
  imports: [TenantModule],
  controllers: [WechatOpenEventController, WechatOpenController],
  providers: [WechatOpenService],
  exports: [WechatOpenService],
})
export class WechatOpenModule {}
