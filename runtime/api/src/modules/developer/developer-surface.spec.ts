import { NotFoundException } from '@nestjs/common';
import { DeveloperSurfaceGuard, developerSurfaceEnabled, DEVELOPER_SURFACE_CLOSED } from './developer-surface';

describe('开发者 API 首发开关', () => {
  const previous = process.env.DEVELOPER_SURFACE_ENABLED;
  afterEach(() => {
    if (previous === undefined) delete process.env.DEVELOPER_SURFACE_ENABLED;
    else process.env.DEVELOPER_SURFACE_ENABLED = previous;
  });

  it('默认关闭，关闭时路由按未开放处理', () => {
    delete process.env.DEVELOPER_SURFACE_ENABLED;
    expect(developerSurfaceEnabled()).toBe(false);
    expect(() => new DeveloperSurfaceGuard().canActivate()).toThrow(NotFoundException);
    expect(() => new DeveloperSurfaceGuard().canActivate()).toThrow(DEVELOPER_SURFACE_CLOSED);
  });

  it('只有 DEVELOPER_SURFACE_ENABLED=true 才打开', () => {
    process.env.DEVELOPER_SURFACE_ENABLED = '1';
    expect(developerSurfaceEnabled()).toBe(false);
    process.env.DEVELOPER_SURFACE_ENABLED = 'true';
    expect(new DeveloperSurfaceGuard().canActivate()).toBe(true);
  });
});
