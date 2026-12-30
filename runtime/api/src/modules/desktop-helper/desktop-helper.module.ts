import { Module } from '@nestjs/common';
import { DesktopHelperController } from './desktop-helper.controller';

@Module({
  controllers: [DesktopHelperController],
})
export class DesktopHelperModule {}
