import { Module } from '@nestjs/common';
import { ContentService } from './content.service';
import { ContentCollabService } from './content-collab.service';
import { ContentController } from './content.controller';
import { ReviewShareController } from './review-share.controller';

@Module({
  providers: [ContentService, ContentCollabService],
  controllers: [ContentController, ReviewShareController],
  exports: [ContentService],
})
export class ContentModule {}
