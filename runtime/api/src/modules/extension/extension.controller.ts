import { Body, Controller, Get, Post, Request, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { zipStore } from './zip-store';
import { ExtensionMetricsService } from './extension-metrics.service';

function extensionRoot(): string {
  const candidates = [
    join(process.cwd(), 'browser-extension-cn'),
    join(process.cwd(), '..', 'browser-extension-cn'),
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
    if (name === 'scripts' || name === 'dist' || name === 'package.json' || name === 'node_modules') continue;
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
  constructor(private readonly metrics: ExtensionMetricsService) {}

  @Get('guide')
  guide() {
    return {
      name: '多端燕浏览器助手',
      browsers: ['谷歌浏览器', '微软 Edge', '360 极速浏览器'],
      steps: [
        '点击「下载扩展压缩包」，把压缩包解压到一个固定文件夹，之后不要移动这个文件夹。',
        '谷歌浏览器打开 chrome://extensions ，微软 Edge 打开 edge://extensions ，360 极速浏览器打开扩展管理页。',
        '打开「开发者模式」，点「加载已解压的扩展程序」，选中刚才解压出来的文件夹。',
        '回到多端燕发布中心，打开一条待人工发布任务，点「一键填入发布页」。',
        '登录对应内容平台并打开发布页，再打开助手点「填入当前发布页」。助手会用本地输入事件填入标题、正文、话题，并尝试上传封面、配图和视频。',
        '核对无误后，由你亲自点击平台上的发布按钮。助手不会代点发布，也不会读取密码、Cookie 或平台登录信息。',
        '打开创作者数据页后，可在助手里点「一键采集本页数据回传多端燕」。助手只读取当前页已经显示的数字，再写入多端燕数据分析。也可以继续用标准表格导入。',
      ],
      platforms: ['小红书', '抖音', '视频号', '头条号', '知乎', 'B站', '微信公众号', '百家号', '微博', '快手'],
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

  @Get('return-tasks')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  returnTasks(@Request() req: any) {
    return this.metrics.listReturnTasks(req.user.tenantId);
  }

  @Post('metrics')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  recordMetrics(@Request() req: any, @Body() body: Record<string, unknown>) {
    return this.metrics.recordFromExtension(req.user.tenantId, body ?? {}, req.user.sub);
  }
}
