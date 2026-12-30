-- 长视频智能切片任务
CREATE TABLE IF NOT EXISTS "video_clip_jobs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_kind" TEXT NOT NULL,
    "source_job_id" TEXT,
    "source_url" TEXT,
    "source_name" TEXT,
    "crop_mode" TEXT NOT NULL DEFAULT 'center',
    "status" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "duration_seconds" DOUBLE PRECISION,
    "transcript" JSONB,
    "highlights" JSONB NOT NULL DEFAULT '[]',
    "cost_cny" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "video_clip_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "video_clip_jobs_tenant_id_created_at_idx" ON "video_clip_jobs"("tenant_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "video_clip_jobs" ADD CONSTRAINT "video_clip_jobs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
