import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CATALOG_RULES, CATALOG_SKILLS, CatalogItem, catalogItem } from './catalog-items';
import { SubmitCatalogReviewDto } from './dto/submit-catalog-review.dto';
import {
  acceptReviewerName,
  adminReviewView,
  cleanNote,
  decisionLabel,
  parseDecision,
  publicReviewLabel,
  StoredReview,
} from './review-state';

const ADMIN_ROLES = ['owner', 'admin'] as const;
const NOTE_LIMIT = 2000;

export interface ReviewActor {
  id?: string;
  sub?: string;
  tenantId?: string;
}

interface ReviewLogRow {
  reviewer_name?: string | null;
  decision?: string | null;
  note?: string | null;
  actor_user_id?: string | null;
  created_at?: Date | string | null;
}

interface ReviewRow extends StoredReview {
  kind: string;
  item_id: string;
  logs?: ReviewLogRow[];
}

@Injectable()
export class CatalogReviewService {
  constructor(private readonly prisma: PrismaService) {}

  async listForAdmin(actor: ReviewActor | undefined) {
    await this.assertAdmin(actor);
    const rows = await this.rows();
    const skills = CATALOG_SKILLS.map((item) => this.present(item, rows.get(`skill:${item.id}`)));
    const rules = CATALOG_RULES.map((item) => this.present(item, rows.get(`rule:${item.id}`)));
    const all = [...skills, ...rules];
    return {
      skills,
      rules,
      counts: {
        skills: skills.length,
        rules: rules.length,
        pending: all.filter((item) => item.status === 'pending').length,
        approved: all.filter((item) => item.status === 'approved').length,
        changes_requested: all.filter((item) => item.status === 'changes_requested').length,
      },
    };
  }

  async submit(actor: ReviewActor | undefined, kind: string, itemId: string, body: SubmitCatalogReviewDto) {
    const admin = await this.assertAdmin(actor);
    const item = catalogItem(kind, itemId);
    if (!item) throw new NotFoundException('没有这条技能或规则');
    const reviewerName = acceptReviewerName(body?.reviewer_name);
    if (!reviewerName) throw new BadRequestException('请填写真实复核人姓名');
    const decision = parseDecision(body?.decision);
    if (!decision) throw new BadRequestException('请选择通过或退回修改');
    const note = cleanNote(body?.note);
    if (note && note.length > NOTE_LIMIT) throw new BadRequestException('审核意见过长');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.catalogHumanReview.upsert({
        where: { kind_item_id: { kind: item.kind, item_id: item.id } },
        create: {
          kind: item.kind,
          item_id: item.id,
          status: decision,
          reviewer_name: reviewerName,
          reviewed_at: now,
          note,
        },
        update: {
          status: decision,
          reviewer_name: reviewerName,
          reviewed_at: now,
          note,
        },
      });
      await tx.catalogHumanReviewLog.create({
        data: {
          review_id: saved.id,
          reviewer_name: reviewerName,
          decision,
          note,
          actor_user_id: admin.userId,
        },
      });
    });
    const rows = await this.rows();
    return this.present(item, rows.get(`${item.kind}:${item.id}`));
  }

  async approvedReviewDates(kind: 'skill' | 'rule'): Promise<Map<string, string>> {
    const rows = await this.prisma.catalogHumanReview.findMany({ where: { kind } });
    const dates = new Map<string, string>();
    for (const row of rows) {
      const label = publicReviewLabel(row);
      if (label.human_review_status === '已通过人工审核' && label.human_reviewed_at) {
        dates.set(row.item_id, label.human_reviewed_at);
      }
    }
    return dates;
  }

  async adminSummary(kind: 'skill' | 'rule') {
    const items = kind === 'skill' ? CATALOG_SKILLS : CATALOG_RULES;
    const rows = await this.rows();
    let approved = 0;
    let changes = 0;
    for (const item of items) {
      const view = adminReviewView(rows.get(`${kind}:${item.id}`));
      if (view.status === 'approved') approved += 1;
      else if (view.status === 'changes_requested') changes += 1;
    }
    return {
      total: items.length,
      pending: items.length - approved - changes,
      approved,
      changes_requested: changes,
    };
  }

  private async assertAdmin(actor: ReviewActor | undefined): Promise<{ userId: string }> {
    const userId = actor?.id || actor?.sub;
    const tenantId = actor?.tenantId;
    if (!userId || !tenantId) {
      throw new ForbiddenException('没有访问权限。只有工作区所有者或管理员可以审核技能与规则。');
    }
    const manager = await this.prisma.user.findFirst({
      where: { id: userId, tenant_id: tenantId, status: 'active', role: { in: [...ADMIN_ROLES] } },
      select: { id: true },
    });
    if (!manager) {
      throw new ForbiddenException('没有访问权限。只有工作区所有者或管理员可以审核技能与规则。');
    }
    return { userId: manager.id };
  }

  private async rows(): Promise<Map<string, ReviewRow>> {
    const stored = await this.prisma.catalogHumanReview.findMany({
      include: { logs: { orderBy: { created_at: 'desc' } } },
    });
    return new Map(stored.map((row) => [`${row.kind}:${row.item_id}`, row]));
  }

  private present(item: CatalogItem, row: ReviewRow | undefined) {
    const view = adminReviewView(row);
    const history = (row?.logs ?? []).flatMap((log) => {
      const name = acceptReviewerName(log.reviewer_name);
      const at = log.created_at ? new Date(log.created_at) : null;
      if (!name || !at || Number.isNaN(at.getTime())) return [];
      return [{
        reviewer_name: name,
        decision: log.decision ?? '',
        decision_label: decisionLabel(String(log.decision ?? '')),
        note: cleanNote(log.note),
        created_at: at.toISOString(),
        actor_user_id: log.actor_user_id ?? null,
      }];
    });
    return {
      kind: item.kind,
      id: item.id,
      title: item.title,
      summary: item.summary,
      body: item.body,
      sources: item.sources,
      status: view.status,
      status_label: view.status_label,
      reviewer_name: view.reviewer_name,
      reviewed_at: view.reviewed_at,
      note: view.note,
      history,
    };
  }
}
