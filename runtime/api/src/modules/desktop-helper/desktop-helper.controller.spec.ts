import { DesktopHelperController } from './desktop-helper.controller';

describe('多端燕桌面矩阵助手说明', () => {
  it('返回中文安装步骤、本地协议和六大平台，并写明不导出登录信息', () => {
    const guide = new DesktopHelperController().guide();
    expect(guide.name).toBe('多端燕桌面矩阵助手 v1.0');
    expect(guide.protocol).toBe('duoduanyan-helper://import');
    expect(guide.localBridge).toContain('127.0.0.1:17831');
    expect(guide.platforms).toEqual(['小红书', '抖音', '视频号', '今日头条', '知乎', 'B站']);
    expect(guide.steps.join('')).toMatch(/亲自点击/);
    expect(guide.notices.join('')).toMatch(/Cookie/);
    expect(JSON.stringify(guide)).not.toMatch(/document\.cookie|chrome\.cookies/);
  });
});
