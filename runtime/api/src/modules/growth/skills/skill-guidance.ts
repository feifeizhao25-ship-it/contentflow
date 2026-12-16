import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 把技能自己的方法段放进模型提示词。文件缺失或没有方法段时不编一段。 */
export function skillGuidanceForPrompt(skillId: string | undefined): string {
  const id = String(skillId ?? '').trim();
  if (!/^[a-z0-9-]{3,80}$/.test(id)) return '';
  const file = join(__dirname, 'library', id, 'SKILL.md');
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return '';
  }
  const method = text.split('## 方法')[1]?.split('## 来源')[0]?.trim();
  if (!method) return '';
  return `按技能「${id}」的方法起草。下面是产品自己的写法，不是已核验的平台规则：\n${method}`;
}
