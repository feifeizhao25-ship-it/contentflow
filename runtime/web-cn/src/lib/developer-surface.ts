/** 与后端 DEVELOPER_SURFACE_ENABLED 同一含义。默认关闭，界面不提供入口。 */
export function developerSurfaceEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEVELOPER_SURFACE_ENABLED === 'true';
}
