-- 国内版 13 个技能与 13 条规则的人工审核记录。
-- status 默认 pending。本迁移不写入审核人姓名，也不把任何一条改成 approved。
CREATE TABLE "catalog_human_reviews" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewer_name" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_human_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "catalog_human_reviews_kind_item_id_key" ON "catalog_human_reviews"("kind", "item_id");

ALTER TABLE "catalog_human_reviews"
    ADD CONSTRAINT "catalog_human_reviews_status_check"
    CHECK ("status" IN ('pending', 'approved', 'changes_requested'));

CREATE TABLE "catalog_human_review_logs" (
    "id" TEXT NOT NULL,
    "review_id" TEXT NOT NULL,
    "reviewer_name" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT,
    "actor_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalog_human_review_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "catalog_human_review_logs_review_id_idx" ON "catalog_human_review_logs"("review_id");

ALTER TABLE "catalog_human_review_logs"
    ADD CONSTRAINT "catalog_human_review_logs_review_id_fkey"
    FOREIGN KEY ("review_id") REFERENCES "catalog_human_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "catalog_human_reviews" ("id", "kind", "item_id", "status") VALUES
('chr-skill-topic-selection', 'skill', 'topic-selection', 'pending'),
('chr-skill-platform-copy', 'skill', 'platform-copy', 'pending'),
('chr-skill-title-cover', 'skill', 'title-cover', 'pending'),
('chr-skill-schedule', 'skill', 'schedule', 'pending'),
('chr-skill-seo-aso-keywords', 'skill', 'seo-aso-keywords', 'pending'),
('chr-skill-geo-cn-search', 'skill', 'geo-cn-search', 'pending'),
('chr-skill-cn-fenfaxia-template-seo', 'skill', 'cn-fenfaxia-template-seo', 'pending'),
('chr-skill-cn-fenfaxia-geo-monitor', 'skill', 'cn-fenfaxia-geo-monitor', 'pending'),
('chr-skill-cn-fenfaxia-newterm-radar', 'skill', 'cn-fenfaxia-newterm-radar', 'pending'),
('chr-skill-cn-fenfaxia-mp-article-draft', 'skill', 'cn-fenfaxia-mp-article-draft', 'pending'),
('chr-skill-cn-fenfaxia-video-script', 'skill', 'cn-fenfaxia-video-script', 'pending'),
('chr-skill-cn-fenfaxia-aso', 'skill', 'cn-fenfaxia-aso', 'pending'),
('chr-skill-cn-growth-compliance-gate', 'skill', 'cn-growth-compliance-gate', 'pending'),
('chr-rule-cf-rule-001', 'rule', 'cf-rule-001', 'pending'),
('chr-rule-cf-rule-002', 'rule', 'cf-rule-002', 'pending'),
('chr-rule-cf-rule-003', 'rule', 'cf-rule-003', 'pending'),
('chr-rule-cf-rule-004', 'rule', 'cf-rule-004', 'pending'),
('chr-rule-cf-rule-005', 'rule', 'cf-rule-005', 'pending'),
('chr-rule-cf-rule-006', 'rule', 'cf-rule-006', 'pending'),
('chr-rule-cf-rule-007', 'rule', 'cf-rule-007', 'pending'),
('chr-rule-cf-rule-008', 'rule', 'cf-rule-008', 'pending'),
('chr-rule-cf-rule-009', 'rule', 'cf-rule-009', 'pending'),
('chr-rule-cf-rule-010', 'rule', 'cf-rule-010', 'pending'),
('chr-rule-cf-rule-011', 'rule', 'cf-rule-011', 'pending'),
('chr-rule-cf-rule-012', 'rule', 'cf-rule-012', 'pending'),
('chr-rule-cf-rule-013', 'rule', 'cf-rule-013', 'pending');
