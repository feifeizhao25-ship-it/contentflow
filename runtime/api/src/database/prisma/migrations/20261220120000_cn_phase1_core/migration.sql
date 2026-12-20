-- 国内版第一阶段：行业合规包、自定义敏感词、多镜头分镜。
CREATE TABLE IF NOT EXISTS "tenant_compliance_settings" (
    "tenant_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL DEFAULT 'general',
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tenant_compliance_settings_pkey" PRIMARY KEY ("tenant_id")
);

CREATE TABLE IF NOT EXISTS "tenant_sensitive_words" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '自定义',
    "replacement" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tenant_sensitive_words_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tenant_sensitive_words_tenant_id_word_key" ON "tenant_sensitive_words"("tenant_id", "word");
CREATE INDEX IF NOT EXISTS "tenant_sensitive_words_tenant_id_idx" ON "tenant_sensitive_words"("tenant_id");

CREATE TABLE IF NOT EXISTS "video_storyboards" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "platform" TEXT,
    "shots" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "video_storyboards_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "video_storyboards_tenant_id_created_at_idx" ON "video_storyboards"("tenant_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "tenant_compliance_settings" ADD CONSTRAINT "tenant_compliance_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "tenant_sensitive_words" ADD CONSTRAINT "tenant_sensitive_words_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "video_storyboards" ADD CONSTRAINT "video_storyboards_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
