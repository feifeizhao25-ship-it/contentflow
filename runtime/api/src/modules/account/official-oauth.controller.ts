import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OfficialOauthService } from './official-oauth.service';

@ApiTags('accounts')
@Controller('accounts/oauth')
export class OfficialOauthController {
  constructor(private readonly oauth: OfficialOauthService) {}

  @Get(':platform/callback')
  @ApiOperation({ summary: '接收开放平台授权回调，换取并加密保存凭证' })
  async callback(
    @Param('platform') platform: string,
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    try {
      const done = await this.oauth.finishCallback(platform, String(code || ''), String(state || ''));
      return res.redirect(done.redirect);
    } catch (error) {
      const message = error instanceof Error ? error.message : '授权没有完成，请重新发起授权';
      const web = String(process.env.CN_WEB_ORIGIN || '').replace(/\/$/, '');
      const target = `${web || ''}/accounts?oauth_error=${encodeURIComponent(message)}`;
      return res.redirect(target.startsWith('http') || target.startsWith('/') ? target : `/accounts?oauth_error=${encodeURIComponent('授权没有完成，请重新发起授权')}`);
    }
  }
}
