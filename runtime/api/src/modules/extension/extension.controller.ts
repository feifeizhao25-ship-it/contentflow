import { Controller, Get, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { zipStore } from './zip-store';

function extensionRoot(): string {
  const candidates = [
    join(process.cwd(), 'browser-extension-cn'),
    join(__dirname, '..', '..', '..', 'browser-extension-cn'),
    join(__dirname, '..', '..', '..', '..', 'browser-extension-cn'),
  ];
  return candidates.find((dir) => {
    try { return statSync(join(dir, 'manifest.json')).isFile(); } catch { return false; }
  }) || candidates[0];
}

function collect(dir: string, prefix = ''): Array<{ name: string; data: Buffer }> {
  const out: Array<{ name: string; data: Buffer }> = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) out.push(...collect(full, rel));
    else out.push({ name: rel, data: readFileSync(full) });
  }
  return out;
}

@ApiTags('extension')
@Controller('extension')
export class ExtensionController {
  @Get('guide')
  guide() {
    return {
      name: '分发侠一键填单浏览器助手',
      browsers: ['谷歌浏览器', '微软 Edge'],
      steps: [
        '下载扩展压缩包并解压到本地文件夹。',
        '打开浏览器的扩展管理页，打开开发者模式。',
        '选择「加载已解压的扩展程序」，选中解压后的文件夹。',
        '登录对应内容平台并打开发布页，在助手里粘贴标题、正文和话题，点「填入当前发布页」。',
        '核对无误后，由你亲自点击平台上的发布按钮。助手不会代点发布，也不会读取密码。',
        '平台后台的阅读、点赞等数据请你导出或抄录后，回到分发侠数据复盘页用标准表格导入。助手不会偷偷采集未授权数据。',
      ],
      platforms: ['微信公众号', '小红书', '抖音', 'B站', '知乎', '头条号', '百家号', '微博'],
    };
  }

  @Get('package.zip')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  download(@Res() res: Response) {
    const root = extensionRoot();
    const files = collect(root);
    const zip = zipStore(files);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="fenfaxia-fill-helper.zip"');
    res.status(200).send(zip);
  }
}
