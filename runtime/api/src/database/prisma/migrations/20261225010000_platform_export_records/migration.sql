-- 用户上传的平台后台导出记录。按工作区 + 平台 + 去重键唯一，重复导入只更新真实指标。
CREATE TABLE IF NOT EXISTS "platform_export_records" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "imported_by" TEXT,
    "platform" TEXT NOT NULL,
    "external_id" TEXT,
    "title" TEXT NOT NULL,
    "title_normalized" TEXT NOT NULL,
    "published_at" TIMESTAMP(3),
    "published_day" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "comments" INTEGER NOT NULL DEFAULT 0,
    "shares" INTEGER NOT NULL DEFAULT 0,
    "saves" INTEGER NOT NULL DEFAULT 0,
    "completion_rate" DOUBLE PRECISION,
    "avg_play_seconds" DOUBLE PRECISION,
    "extra_metrics" JSONB NOT NULL DEFAULT '{}',
    "source_filename" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "platform_export_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "platform_export_records_tenant_id_platform_dedupe_key_key"
  ON "platform_export_records"("tenant_id", "platform", "dedupe_key");
CREATE INDEX IF NOT EXISTS "platform_export_records_tenant_id_platform_idx"
  ON "platform_export_records"("tenant_id", "platform");
CREATE INDEX IF NOT EXISTS "platform_export_records_tenant_id_published_at_idx"
  ON "platform_export_records"("tenant_id", "published_at");

DO $$ BEGIN
  ALTER TABLE "platform_export_records"
    ADD CONSTRAINT "platform_export_records_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
