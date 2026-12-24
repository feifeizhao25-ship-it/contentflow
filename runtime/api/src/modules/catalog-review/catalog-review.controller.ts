import { Body, Controller, Get, Param, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DomesticOnlyGuard } from '../library/domestic-only.guard';
import { CatalogReviewService, ReviewActor } from './catalog-review.service';
import { SubmitCatalogReviewDto } from './dto/submit-catalog-review.dto';

@ApiTags('catalog-review')
@ApiBearerAuth()
@UseGuards(DomesticOnlyGuard, JwtAuthGuard)
@Controller('admin/catalog-reviews')
export class CatalogReviewController {
  constructor(private readonly reviews: CatalogReviewService) {}

  @Get()
  @ApiOperation({ summary: '管理员查看 21 个技能与 13 条规则的人工审核状态' })
  list(@Request() req: { user?: ReviewActor }) {
    return this.reviews.listForAdmin(req.user);
  }

  @Post(':kind/:id')
  @ApiOperation({ summary: '提交人工审核：通过或退回修改' })
  submitPost(
    @Request() req: { user?: ReviewActor },
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: SubmitCatalogReviewDto,
  ) {
    return this.reviews.submit(req.user, kind, id, body);
  }

  @Patch(':kind/:id')
  @ApiOperation({ summary: '更新人工审核：通过或退回修改' })
  submitPatch(
    @Request() req: { user?: ReviewActor },
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: SubmitCatalogReviewDto,
  ) {
    return this.reviews.submit(req.user, kind, id, body);
  }
}
