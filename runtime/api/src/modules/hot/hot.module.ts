import { Module } from '@nestjs/common';
import { HotService } from './hot.service';
import { TopicIdeaService } from './topic-idea.service';
import { HotController } from './hot.controller';

@Module({
  providers: [HotService, TopicIdeaService],
  controllers: [HotController],
  exports: [HotService],
})
export class HotModule {}
