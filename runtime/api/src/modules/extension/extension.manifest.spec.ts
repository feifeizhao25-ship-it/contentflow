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
  });

  it('覆盖快手和视频号发布页，且不申请 Cookie 权限', () => {
    const hosts = (manifest.host_permissions as string[]).join(' ');
    expect(hosts).toContain('cp.kuaishou.com');
    expect(hosts).toContain('channels.weixin.qq.com');
    expect(manifest.permissions).not.toContain('cookies');
    expect(JSON.stringify(manifest)).not.toMatch(/chrome\.cookies|document\.cookie/);
  });
});
