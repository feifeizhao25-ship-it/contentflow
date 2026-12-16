import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { platformRule } from '../../ai/platform-adaptation';
import { skillGuidanceForPrompt } from './skill-guidance';

describe('平台篇幅规则评测', () => {
  it('小红书正文上限按产品规则是 1000 字，并标明不是已核验', () => {
    const rule = platformRule('xhs');
    expect(rule.name).toBe('小红书');
    expect(rule.maxChars).toBe(1000);
    expect(rule.style).not.toMatch(/已核验|已审核/);
  });

  it('产品标题上限仍是 50 字；20 字说法不改产品，记为待主人定', () => {
    const src = readFileSync(join(__dirname, '../../ai/title-parser.ts'), 'utf8');
    expect(src).toContain('MAX_TITLE_LENGTH = 50');
    expect(src).not.toContain('MAX_TITLE_LENGTH = 20');
    const skill = readFileSync(join(__dirname, 'library/title-cover/SKILL.md'), 'utf8');
    expect(skill).toContain('待主人定');
    expect(skill).toContain('待审核');
  });

  it('排期技能的方法会进入提示词，且没有写死钟点', () => {
    const text = skillGuidanceForPrompt('schedule');
    expect(text).toContain('20');
    expect(text).not.toContain('12:15');
    expect(text).not.toContain('20:30');
    expect(skillGuidanceForPrompt('nope')).toBe('');
  });
});
