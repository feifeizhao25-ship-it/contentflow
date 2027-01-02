import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { VipMemoryCategory } from '../vip-memory.service';

export const VIP_MEMORY_CATEGORIES: readonly VipMemoryCategory[] = [
  'brand_persona',
  'viral_style',
  'compliance_pitfalls',
];

export class AddVipMemoryDto {
  @ApiProperty({ description: '用户唯一标识', example: 'user-001' })
  @IsString({ message: '用户标识必须为字符串' })
  @IsNotEmpty({ message: '用户标识不能为空' })
  @MaxLength(128, { message: '用户标识长度不能超过 128 个字符' })
  user_id: string;

  @ApiPropertyOptional({
    description: '记忆分类',
    enum: VIP_MEMORY_CATEGORIES,
    default: 'brand_persona',
  })
  @IsOptional()
  @IsIn(VIP_MEMORY_CATEGORIES, { message: '记忆分类不正确' })
  category?: VipMemoryCategory;

  @ApiProperty({ description: '私域长期记忆正文', example: '禁用夸大疗效与极限词' })
  @IsString({ message: '记忆内容必须为字符串' })
  @IsNotEmpty({ message: '记忆内容不能为空' })
  @MaxLength(2000, { message: '记忆内容长度不能超过 2000 个字符' })
  content: string;

  @ApiPropertyOptional({ description: '标签列表（最多 10 个）', type: [String] })
  @IsOptional()
  @IsArray({ message: '标签必须为数组' })
  @ArrayMaxSize(10, { message: '标签数量不能超过 10 个' })
  @IsString({ each: true, message: '每个标签必须为字符串' })
  @MaxLength(32, { each: true, message: '单个标签长度不能超过 32 个字符' })
  tags?: string[];
}
