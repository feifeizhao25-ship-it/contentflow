import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WechatBindDto, WechatCredentialDto, WechatDraftDto, WechatPublishDto } from './dto/wechat-open.dto';
import { WechatOpenService } from './wechat-open.service';

function present<T extends { ok: boolean; message?: string }>(result: T) {
  if (!result.ok) throw new BadRequestException(result.message || '公众号操作没有成功，请稍后重试');
  const copy = { ...result } as { ok?: boolean };
  delete copy.ok;
  return copy;
}

async function run<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new BadRequestException('公众号操作没有成功，请稍后重试');
  }
}

@ApiTags('wechat-open')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('wechat-open')
export class WechatOpenController {
  constructor(private readonly wechat: WechatOpenService) {}

  @Get('status')
  @ApiOperation({ summary: '公众号第三方平台是否已配置，以及当前用户已绑定的公众号' })
  status(@Req() req: { user: { tenantId: string } }) {
    return run(() => this.wechat.connectionStatus(req.user.tenantId).then(present));
  }

  @Get('auth-url')
  @ApiOperation({ summary: '生成带防 CSRF state 的公众号扫码授权链接' })
  authUrl(@Req() req: { user: { tenantId: string; sub: string } }) {
    return run(() => this.wechat.createAuthUrl(req.user.tenantId, req.user.sub).then(present));
  }

  @Post('credentials')
  @HttpCode(200)
  @ApiOperation({ summary: '用公众号 AppID 和 AppSecret 绑定，密钥加密保存且不回显' })
  credentials(@Req() req: { user: { tenantId: string; sub: string } }, @Body() body: WechatCredentialDto) {
    return run(() => this.wechat.bindCredentials(req.user.tenantId, req.user.sub, body.appId, body.appSecret, body.nickname).then(present));
  }

  @Post('bind')
  @HttpCode(200)
  @ApiOperation({ summary: '用授权码绑定当前用户的公众号，令牌加密落库' })
  bind(@Req() req: { user: { tenantId: string; sub: string } }, @Body() body: WechatBindDto) {
    return run(() => this.wechat.bindAccount(req.user.tenantId, req.user.sub, body.authCode, body.state).then(present));
  }

  @Delete('accounts/:id')
  @ApiOperation({ summary: '解绑已绑定的公众号，并清除加密令牌' })
  unbind(@Req() req: { user: { tenantId: string } }, @Param('id') id: string) {
    return run(() => this.wechat.unbindAccount(req.user.tenantId, id).then(present));
  }

  @Post('draft')
  @HttpCode(200)
  @ApiOperation({ summary: '上传封面和正文图片，保存到所选公众号草稿箱' })
  draft(@Req() req: { user: { tenantId: string; sub: string } }, @Body() body: WechatDraftDto) {
    return run(() => this.wechat.saveDraft(req.user.tenantId, req.user.sub, body).then(present));
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({ summary: '用户确认后，把公众号草稿提交 freepublish' })
  publish(@Req() req: { user: { tenantId: string; sub: string } }, @Body() body: WechatPublishDto) {
    return run(() => this.wechat.confirmPublish(req.user.tenantId, req.user.sub, body).then(present));
  }
}
