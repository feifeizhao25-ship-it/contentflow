import { Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { WechatOpenService } from './wechat-open.service';

type RawRequest = Request & { rawBody?: Buffer };

/** 微信服务器回调，没有登录态。验签失败返回中文说明，不报 500。 */
@ApiTags('wechat-open')
@Controller('wechat-open/component')
export class WechatOpenEventController {
  constructor(private readonly wechat: WechatOpenService) {}

  @Get('event')
  @ApiOperation({ summary: '微信开放平台授权事件地址校验' })
  verify(
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Query('echostr') echostr: string,
    @Query('signature') signature: string,
    @Query('msg_signature') msgSignature: string,
    @Res() res: Response,
  ) {
    const result = this.wechat.verifyUrl({ timestamp, nonce, echostr, signature, msgSignature });
    if (!result.ok) {
      res.status(400).type('text/plain; charset=utf-8').send(result.message);
      return;
    }
    res.status(200).type('text/plain; charset=utf-8').send(result.echo);
  }

  @Post('event')
  @HttpCode(200)
  @ApiOperation({ summary: '接收微信推送的 component_verify_ticket' })
  async receive(@Req() req: RawRequest, @Res() res: Response) {
    const result = await this.wechat.receivePush({
      timestamp: String(req.query.timestamp ?? ''),
      nonce: String(req.query.nonce ?? ''),
      msgSignature: String(req.query.msg_signature ?? ''),
      raw: req.rawBody ? req.rawBody.toString('utf8') : '',
      body: req.body,
    });
    if (!result.ok) {
      res.status(400).type('text/plain; charset=utf-8').send(result.message);
      return;
    }
    res.status(200).type('text/plain; charset=utf-8').send('success');
  }
}
