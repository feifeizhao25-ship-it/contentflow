import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';

export const DEVELOPER_SURFACE_CLOSED = '暂未开放';

/** 开发者 API / Playground 首发不上线。只有显式打开才放行。 */
export function developerSurfaceEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEVELOPER_SURFACE_ENABLED === 'true';
}

@Injectable()
export class DeveloperSurfaceGuard implements CanActivate {
  canActivate(): boolean {
    if (!developerSurfaceEnabled()) throw new NotFoundException(DEVELOPER_SURFACE_CLOSED);
    return true;
  }
}
