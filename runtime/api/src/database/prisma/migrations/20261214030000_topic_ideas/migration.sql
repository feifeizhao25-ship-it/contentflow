CREATE TABLE IF NOT EXISTS "topic_ideas" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "created_by" TEXT,
    "text" TEXT NOT NULL,
    "url" TEXT,
    "summary" TEXT,
    "tags" JSONB NOT NULL DEFAULT '[]',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "scheduled_on" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "topic_ideas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "topic_ideas_tenant_id_idx" ON "topic_ideas"("tenant_id");
