/** 开发者 API 密钥列表的解析（纯函数）。只取前缀与名称，后端本来也不返回散列。 */
export interface DeveloperKeyView { id: string; name: string; prefix: string; scopes: string[]; createdAt: string; lastUsedAt: string }

export function parseDeveloperKeys(response: unknown): DeveloperKeyView[] {
  const root: any = response;
  const list: any[] = Array.isArray(root) ? root : Array.isArray(root?.data) ? root.data : [];
  return list
    .filter((k) => k && typeof k.id === 'string')
    .map((k) => ({
      id: k.id,
      name: typeof k.name === 'string' && k.name.trim() ? k.name : '未命名密钥',
      prefix: typeof k.key_prefix === 'string' ? k.key_prefix : '',
      scopes: Array.isArray(k.scopes) ? k.scopes.filter((s: unknown) => typeof s === 'string') : [],
      createdAt: typeof k.created_at === 'string' ? k.created_at : '',
      lastUsedAt: typeof k.last_used_at === 'string' ? k.last_used_at : '',
    }));
}

export const SCOPE_NAMES_ZH: Record<string, string> = { 'content:read': '读取内容', 'content:write': '创建内容' };
export function scopeNameZh(scope: string): string { return SCOPE_NAMES_ZH[scope] ?? '其他权限'; }
