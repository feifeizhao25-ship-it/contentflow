import { Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { isSafeWechatAppId, readWechatPushRaw } from './wechat-open.crypto';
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
    this.writeVerify(res, { timestamp, nonce, echostr, signature, msgSignature });
  }

  @Get('event/:appid')
  @ApiOperation({ summary: '微信开放平台消息与事件接收地址校验（含授权方 AppID）' })
  verifyApp(
    @Param('appid') appid: string,
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Query('echostr') echostr: string,
    @Query('signature') signature: string,
    @Query('msg_signature') msgSignature: string,
    @Res() res: Response,
  ) {
    if (!isSafeWechatAppId(appid)) {
      res.status(400).type('text/plain; charset=utf-8').send('微信回调应用编号不正确');
      return;
    }
    this.writeVerify(res, { timestamp, nonce, echostr, signature, msgSignature });
  }

  @Post('event')
  @HttpCode(200)
  @ApiOperation({ summary: '接收微信推送的 component_verify_ticket' })
  async receive(@Req() req: RawRequest, @Res() res: Response) {
    await this.writePush(req, res);
  }

  @Post('event/:appid')
  @HttpCode(200)
  @ApiOperation({ summary: '接收授权公众号或小程序的消息与事件' })
  async receiveApp(@Param('appid') appid: string, @Req() req: RawRequest, @Res() res: Response) {
    if (!isSafeWechatAppId(appid)) {
      res.status(400).type('text/plain; charset=utf-8').send('微信回调应用编号不正确');
      return;
    }
    await this.writePush(req, res);
  }

  private writeVerify(
    res: Response,
    query: { timestamp: string; nonce: string; echostr: string; signature: string; msgSignature: string },
  ) {
    const result = this.wechat.verifyUrl(query);
    if (!result.ok) {
      res.status(400).type('text/plain; charset=utf-8').send(result.message);
      return;
    }
    res.status(200).type('text/plain; charset=utf-8').send(result.echo);
  }

  private async writePush(req: RawRequest, res: Response) {
    const result = await this.wechat.receiveCallback({
      timestamp: String(req.query.timestamp ?? ''),
      nonce: String(req.query.nonce ?? ''),
      msgSignature: String(req.query.msg_signature ?? ''),
      raw: readWechatPushRaw(req.rawBody, req.body),
      body: req.body,
    });
    if (!result.ok) {
      res.status(400).type('text/plain; charset=utf-8').send(result.message);
      return;
    }
    if (result.followUp) void result.followUp();
    if (result.xml) {
      res.status(200).type('application/xml; charset=utf-8').send(result.reply);
      return;
    }
    res.status(200).type('text/plain; charset=utf-8').send(result.reply || '');
  }
}
