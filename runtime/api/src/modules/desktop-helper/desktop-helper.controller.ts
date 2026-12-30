import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('desktop-helper')
@Controller('desktop-helper')
export class DesktopHelperController {
  @Get('guide')
  guide() {
    return {
      name: '多端燕桌面矩阵助手 v1.0',
      protocol: 'duoduanyan-helper://import',
      localBridge: 'http://127.0.0.1:17831/handoff',
      steps: [
        '在电脑上打开 runtime/desktop-helper-cn，执行 npm install 后执行 npm start，启动多端燕桌面矩阵助手。',
        '在助手里添加账号。每个账号使用独立本地会话，可按分组和平台标签管理，并一键切换窗口。',
        '回到多端燕发布中心，下载交接包，或在助手已启动时点「发送到桌面矩阵助手」。交接包只含标题、正文、话题和素材地址，不含平台登录信息。',
        '在助手中选择本地视频或图片。桌面助手从本机直接放入发布页上传框，可处理 50MB 到 500MB 以上的大视频。',
        '同平台多个账号会按你设置的间隔错峰提醒。请到对应账号窗口核对后，亲自点击平台发布按钮。',
        '发布完成后在人工确认发布台登记已发布。需要回流时打开创作者数据页，由你主动采集本页可见指标。',
      ],
      platforms: ['小红书', '抖音', '视频号', '今日头条', '知乎', 'B站'],
      notices: [
        '不会导出、上传或云端托管任何平台 Cookie 或 Session。',
        '不会逆向调用平台私有发布接口，也不会代点发布。',
        '浏览器助手仍可继续使用；桌面助手用于多账号隔离和大视频本地直传。',
      ],
    };
  }
}
