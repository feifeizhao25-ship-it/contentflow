import { Module } from '@nestjs/common';
import { ContentService } from './content.service';
import { ContentCollabService } from './content-collab.service';
import { ContentController } from './content.controller';

@Module({
  providers: [ContentService, ContentCollabService],
  controllers: [ContentController],
  exports: [ContentService],
})
export class ContentModule {}
