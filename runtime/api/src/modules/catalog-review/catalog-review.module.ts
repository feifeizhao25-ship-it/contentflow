import { Module } from '@nestjs/common';
import { CatalogReviewController } from './catalog-review.controller';
import { CatalogReviewService } from './catalog-review.service';

@Module({
  controllers: [CatalogReviewController],
  providers: [CatalogReviewService],
  exports: [CatalogReviewService],
})
export class CatalogReviewModule {}
