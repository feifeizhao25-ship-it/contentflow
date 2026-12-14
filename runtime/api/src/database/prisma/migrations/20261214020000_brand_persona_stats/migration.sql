-- 品牌人设字段、租户私有资料切片，以及互动数据来源。
ALTER TABLE "personas" ADD COLUMN IF NOT EXISTS "address_as" TEXT;
ALTER TABLE "personas" ADD COLUMN IF NOT EXISTS "audience" TEXT;
ALTER TABLE "personas" ADD COLUMN IF NOT EXISTS "tone" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "personas" ADD COLUMN IF NOT EXISTS "preferred_terms" TEXT NOT NULL DEFAULT '';
ALTER TABLE "personas" ADD COLUMN IF NOT EXISTS "banned_terms" TEXT NOT NULL DEFAULT '';
ALTER TABLE "personas" ADD COLUMN IF NOT EXISTS "sample_paragraph" TEXT NOT NULL DEFAULT '';

ALTER TABLE "ContentStats" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE "ContentStats" ADD COLUMN IF NOT EXISTS "recorded_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "brand_docs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "persona_id" TEXT,
    "filename" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "brand_docs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "brand_chunks" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "heading" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "brand_chunks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "brand_docs_tenant_id_idx" ON "brand_docs"("tenant_id");
CREATE INDEX IF NOT EXISTS "brand_chunks_tenant_id_idx" ON "brand_chunks"("tenant_id");

DO $$ BEGIN
  ALTER TABLE "brand_docs" ADD CONSTRAINT "brand_docs_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "personas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "brand_chunks" ADD CONSTRAINT "brand_chunks_doc_id_fkey" FOREIGN KEY ("doc_id") REFERENCES "brand_docs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
