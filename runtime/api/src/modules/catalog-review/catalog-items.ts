/**
 * 国内版 13 个技能与 13 条规则的只读目录。
 * 正文来自现有技能文件和规则库 JSON，不改它们的审核状态。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TRAFFIC_SKILLS } from '../growth/skills/catalog';
import ruleLibrary from '../library/data/rule-library.json';

export interface CatalogSourceLink {
  label: string;
  url: string | null;
}

export interface CatalogItem {
  kind: 'skill' | 'rule';
  id: string;
  title: string;
  summary: string;
  body: string;
  sources: CatalogSourceLink[];
}

interface RawRule {
  id: string;
  title: string;
  summary: string;
  source?: { url?: string; publisher?: string; title?: string; doc_no?: string };
  review_status?: string;
}

const URL_RE = /https?:\/\/[^\s)]+/g;

function trimUrl(url: string): string {
  return url.replace(/[.,，。]+$/g, '');
}

function skillSources(markdown: string): CatalogSourceLink[] {
  const section = markdown.split(/^## 来源\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  const lines = section.split('\n').map((line) => line.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean);
  const links = lines.map((line) => {
    const found = line.match(URL_RE);
    return { label: line, url: found ? trimUrl(found[0]) : null };
  });
  const known = new Set(links.map((link) => link.url).filter((url): url is string => !!url));
  for (const match of markdown.matchAll(URL_RE)) {
    const url = trimUrl(match[0]);
    if (known.has(url)) continue;
    known.add(url);
    links.push({ label: url, url });
  }
  return links;
}

function ruleBody(entry: RawRule): string {
  return JSON.stringify(entry, null, 2);
}

function ruleSources(entry: RawRule): CatalogSourceLink[] {
  const source = entry.source ?? {};
  const url = typeof source.url === 'string' && /^https?:\/\//i.test(source.url) ? source.url : null;
  const label = [source.publisher, source.title, source.doc_no].filter((part) => typeof part === 'string' && part.trim()).join(' · ');
  return [{ label: label || url || entry.id, url }];
}

function loadSkills(): CatalogItem[] {
  return TRAFFIC_SKILLS.map((skill) => {
    const file = join(__dirname, '../growth/skills/library', skill.id, 'SKILL.md');
    const body = readFileSync(file, 'utf8');
    return {
      kind: 'skill' as const,
      id: skill.id,
      title: skill.title,
      summary: skill.summary,
      body,
      sources: skillSources(body),
    };
  });
}

function loadRules(): CatalogItem[] {
  const entries = (ruleLibrary as { entries?: RawRule[] }).entries ?? [];
  return entries.map((entry) => ({
    kind: 'rule' as const,
    id: entry.id,
    title: entry.title,
    summary: entry.summary,
    body: ruleBody(entry),
    sources: ruleSources(entry),
  }));
}

export const CATALOG_SKILLS: CatalogItem[] = loadSkills();
export const CATALOG_RULES: CatalogItem[] = loadRules();

export function catalogItem(kind: string, id: string): CatalogItem | undefined {
  const list = kind === 'skill' ? CATALOG_SKILLS : kind === 'rule' ? CATALOG_RULES : [];
  return list.find((item) => item.id === id);
}

if (CATALOG_SKILLS.length !== 13 || CATALOG_RULES.length !== 13) {
  throw new Error(`catalog review expects 13 skills and 13 rules, got ${CATALOG_SKILLS.length} and ${CATALOG_RULES.length}`);
}
