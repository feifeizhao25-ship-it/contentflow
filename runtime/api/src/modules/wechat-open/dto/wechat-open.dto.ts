import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class WechatBindDto {
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  authCode!: string;

  @IsString()
  @MinLength(16)
  @MaxLength(128)
  state!: string;
}

export class WechatCredentialDto {
  @IsString()
  @MinLength(8)
  @MaxLength(40)
  appId!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  appSecret!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  nickname?: string;
}

export class WechatDraftDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  contentId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  accountId?: string;

  @IsOptional()
  @IsBoolean()
  riskAcknowledged?: boolean;
}

export class WechatPublishDto extends WechatDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  mediaId?: string;

  @IsBoolean()
  confirmed!: boolean;
}
