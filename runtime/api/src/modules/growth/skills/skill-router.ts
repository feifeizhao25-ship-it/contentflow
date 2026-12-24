/**
 * 国内技能路由：意图 0.55 + 平台 0.25 + 效用 EMA 0.20。
 * 主技能之后必须再走 cn-growth-compliance-gate。
 */
import { TRAFFIC_SKILLS, TrafficSkill, skillById } from './catalog';
import { UtilityLedger } from '../self-improve/utility';

export interface SkillRouteInput {
  query: string;
  platform?: string;
  plan?: string;
  tenantId?: string;
  ledger?: UtilityLedger;
}

export interface SkillRouteHit {
  skill: TrafficSkill;
  score: number;
  intentMatch: number;
  platformMatch: number;
  utilityEma: number;
}

export interface SkillRouteResult {
  primary: SkillRouteHit | null;
  companions: SkillRouteHit[];
  complianceGate: TrafficSkill;
  blockedVip: string[];
}

const PAID_PLANS = new Set(['creator', 'pro', 'team', 'enterprise', 'business']);

function norm(text: string): string {
  return String(text ?? '').normalize('NFKC').toLowerCase();
}

export function intentMatch(query: string, skill: TrafficSkill): number {
  const q = norm(query);
  if (!q) return 0;
  const keys = skill.triggerKeywords.map(norm).filter(Boolean);
  if (!keys.length) return 0;
  let hit = 0;
  for (const key of keys) if (q.includes(key)) hit += 1;
  if (q.includes(norm(skill.title))) hit += 1;
  return Math.min(1, hit / Math.max(1, Math.min(3, keys.length)));
}

export function platformMatch(platform: string | undefined, skill: TrafficSkill): number {
  if (!platform) return 0.5;
  const p = norm(platform);
  if (skill.platforms.includes('all') || skill.platforms.map(norm).includes(p)) return 1;
  return 0;
}

export function skillScore(parts: { intentMatch: number; platformMatch: number; utilityEma: number }): number {
  return 0.55 * parts.intentMatch + 0.25 * parts.platformMatch + 0.2 * parts.utilityEma;
}

export function isPaidPlan(plan: string | undefined): boolean {
  return PAID_PLANS.has(String(plan ?? '').trim());
}

export function routeSkills(input: SkillRouteInput): SkillRouteResult {
  const gate = skillById('cn-growth-compliance-gate');
  if (!gate) throw new Error('missing_compliance_gate');
  const paid = isPaidPlan(input.plan);
  const blockedVip: string[] = [];
  const ranked: SkillRouteHit[] = [];
  for (const skill of TRAFFIC_SKILLS) {
    if (!skill.enabled || skill.status !== 'active') continue;
    if (skill.id === gate.id) continue;
    if (skill.tier === 'vip' && !paid) {
      blockedVip.push(skill.id);
      continue;
    }
    const intent = intentMatch(input.query, skill);
    const platform = platformMatch(input.platform, skill);
    const utility = input.ledger ? input.ledger.utility(skill.id) : 0.5;
    ranked.push({
      skill,
      intentMatch: intent,
      platformMatch: platform,
      utilityEma: utility,
      score: skillScore({ intentMatch: intent, platformMatch: platform, utilityEma: utility }),
    });
  }
  ranked.sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id));
  const primary = ranked[0] && ranked[0].score > 0 ? ranked[0] : ranked[0] ?? null;
  const companions = ranked.filter((item) => item.skill.id !== primary?.skill.id).slice(0, 2);
  return { primary, companions, complianceGate: gate, blockedVip };
}
