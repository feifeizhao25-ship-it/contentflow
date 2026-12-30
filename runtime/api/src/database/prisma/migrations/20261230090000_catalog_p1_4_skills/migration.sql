-- P1-4 新增 8 个国内分发技能的人工审核记录。
-- 全部保持 pending，不写入审核人姓名，也不改成 approved。
INSERT INTO "catalog_human_reviews" ("id", "kind", "item_id", "status") VALUES
('chr-skill-cn-xhs-viral-note', 'skill', 'cn-xhs-viral-note', 'pending'),
('chr-skill-cn-douyin-gold3-script', 'skill', 'cn-douyin-gold3-script', 'pending'),
('chr-skill-cn-mp-deep-article', 'skill', 'cn-mp-deep-article', 'pending'),
('chr-skill-cn-bilibili-knowledge-video', 'skill', 'cn-bilibili-knowledge-video', 'pending'),
('chr-skill-cn-channels-private-domain', 'skill', 'cn-channels-private-domain', 'pending'),
('chr-skill-cn-kuaishou-convert', 'skill', 'cn-kuaishou-convert', 'pending'),
('chr-skill-cn-zhihu-pro-answer', 'skill', 'cn-zhihu-pro-answer', 'pending'),
('chr-skill-cn-multiplatform-anti-copy', 'skill', 'cn-multiplatform-anti-copy', 'pending')
ON CONFLICT ("kind", "item_id") DO NOTHING;
