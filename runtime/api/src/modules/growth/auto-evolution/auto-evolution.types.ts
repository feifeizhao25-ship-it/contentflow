export type EvolutionItemStatus = 'pending_review' | 'approved' | 'rejected_by_eval' | 'rolled_back';

export interface EvolutionDraft {
  id: string;
  kind: 'rag' | 'skill';
  title: string;
  body: string;
  diff?: string;
  status: EvolutionItemStatus;
  created_at: string;
  eval?: { passed: boolean; reason: string };
  version: string;
}

export interface EvolutionRunResult {
  run_id: string;
  kind: 'weekly' | 'manual';
  collected: number;
  drafts: EvolutionDraft[];
  pending_review: number;
  rejected_by_eval: number;
}
