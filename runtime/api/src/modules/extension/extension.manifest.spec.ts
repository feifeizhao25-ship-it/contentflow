import { readFileSync } from 'fs';
import { join } from 'path';

describe('国内版浏览器助手清单', () => {
  const manifest = JSON.parse(readFileSync(join(process.cwd(), 'browser-extension-cn', 'manifest.json'), 'utf8'));

  it('使用 Manifest V3，名称和说明是中文，并带图标', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toMatch(/[\u4e00-\u9fff]/);
    expect(manifest.description).toMatch(/[\u4e00-\u9fff]/);
    expect(manifest.icons['128']).toBe('icons/icon128.png');
    expect(manifest.background.service_worker).toBe('background.js');
    expect(manifest.version).toBe('2.0.0');
    expect(manifest.name).toBe('多端燕浏览器助手');
  });

  it('覆盖六大核心平台和快手发布页，且不申请 Cookie 权限', () => {
    const hosts = (manifest.host_permissions as string[]).join(' ');
    for (const host of ['creator.xiaohongshu.com', 'creator.douyin.com', 'channels.weixin.qq.com', 'mp.toutiao.com', 'zhuanlan.zhihu.com', 'member.bilibili.com', 'cp.kuaishou.com']) {
      expect(hosts).toContain(host);
    }
    expect(manifest.permissions).not.toContain('cookies');
    expect(JSON.stringify(manifest)).not.toMatch(/chrome\.cookies|document\.cookie/);
    const scripts = (manifest.content_scripts as Array<{ js: string[] }>)[0].js.join(' ');
    expect(scripts).toContain('lib/metrics.js');
    expect(scripts).toContain('lib/media-transfer.js');
  });
});
