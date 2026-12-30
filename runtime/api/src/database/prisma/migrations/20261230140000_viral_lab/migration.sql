-- 爆款诊断记录与一键复刻链路
CREATE TABLE IF NOT EXISTS "viral_diagnoses" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_kind" TEXT NOT NULL,
    "source_content_id" TEXT,
    "source_publish_task_id" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "report" JSONB NOT NULL,
    "engine" TEXT NOT NULL,
    "cost_cny" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "viral_diagnoses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "viral_replicas" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "diagnosis_id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "content_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "viral_replicas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "viral_diagnoses_tenant_id_created_at_idx" ON "viral_diagnoses"("tenant_id", "created_at");
CREATE INDEX IF NOT EXISTS "viral_replicas_tenant_id_diagnosis_id_idx" ON "viral_replicas"("tenant_id", "diagnosis_id");

DO $$ BEGIN
  ALTER TABLE "viral_diagnoses" ADD CONSTRAINT "viral_diagnoses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "viral_replicas" ADD CONSTRAINT "viral_replicas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "viral_replicas" ADD CONSTRAINT "viral_replicas_diagnosis_id_fkey" FOREIGN KEY ("diagnosis_id") REFERENCES "viral_diagnoses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
