import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SubmitCatalogReviewDto {
  @IsString({ message: '请填写真实复核人姓名' })
  @IsNotEmpty({ message: '请填写真实复核人姓名' })
  reviewer_name!: string;

  @IsString({ message: '请选择通过或退回修改' })
  @IsIn(['通过', '退回修改'], { message: '请选择通过或退回修改' })
  decision!: string;

  @IsOptional()
  @IsString({ message: '审核意见格式不正确' })
  @MaxLength(2000, { message: '审核意见过长' })
  note?: string;
}
