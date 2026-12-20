/** 创作页未保存的生成结果。按账号和工作区隔离，保存或清空后删除。 */

export interface StudioDraft {
  topic: string;
  titles: string[];
  selectedTitle: string;
  script: string;
  coverUrl: string;
  selectedPlatforms: string[];
  visualPrompts: string[];
  scriptIsAi: boolean;
  coverIsAi: boolean;
  wizardStep: number;
  linkedContentId: string;
}

export function studioDraftKey(userId: string, tenantId: string): string {
  return `fenfaxia.studio.draft.${userId || 'anon'}.${tenantId || 'workspace'}`;
}

export function readStudioDraft(userId: string, tenantId: string): StudioDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(studioDraftKey(userId, tenantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudioDraft>;
    if (!parsed || typeof parsed.script !== 'string' || !parsed.script.trim()) return null;
    return {
      topic: String(parsed.topic ?? ''),
      titles: Array.isArray(parsed.titles) ? parsed.titles.map(String) : [],
      selectedTitle: String(parsed.selectedTitle ?? ''),
      script: parsed.script,
      coverUrl: String(parsed.coverUrl ?? ''),
      selectedPlatforms: Array.isArray(parsed.selectedPlatforms) ? parsed.selectedPlatforms.map(String) : ['xhs'],
      visualPrompts: Array.isArray(parsed.visualPrompts) ? parsed.visualPrompts.map(String) : [],
      scriptIsAi: parsed.scriptIsAi === true,
      coverIsAi: parsed.coverIsAi === true,
      wizardStep: Number.isFinite(parsed.wizardStep) ? Number(parsed.wizardStep) : 1,
      linkedContentId: String(parsed.linkedContentId ?? ''),
    };
  } catch {
    return null;
  }
}

export function writeStudioDraft(userId: string, tenantId: string, draft: StudioDraft): void {
  if (typeof window === 'undefined') return;
  if (!draft.script.trim()) {
    clearStudioDraft(userId, tenantId);
    return;
  }
  window.localStorage.setItem(studioDraftKey(userId, tenantId), JSON.stringify(draft));
}

export function clearStudioDraft(userId: string, tenantId: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(studioDraftKey(userId, tenantId));
}
