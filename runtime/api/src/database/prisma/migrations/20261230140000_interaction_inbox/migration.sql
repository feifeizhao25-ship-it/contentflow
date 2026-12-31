-- 跨平台评论 / 私信聚合收件箱。只新增表，不改既有表结构。
CREATE TABLE IF NOT EXISTS "interaction_messages" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "imported_by" TEXT,
    "platform" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'unread',
    "intent" TEXT NOT NULL DEFAULT 'normal',
    "author_name" TEXT,
    "body" TEXT NOT NULL,
    "source_url" TEXT,
    "external_id" TEXT,
    "content_id" TEXT,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "read_at" TIMESTAMP(3),
    "replied_at" TIMESTAMP(3),
    "high_intent_at" TIMESTAMP(3),
    "dedupe_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "interaction_messages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "interaction_messages_tenant_id_platform_dedupe_key_key" ON "interaction_messages"("tenant_id", "platform", "dedupe_key");
CREATE INDEX IF NOT EXISTS "interaction_messages_tenant_id_status_idx" ON "interaction_messages"("tenant_id", "status");
CREATE INDEX IF NOT EXISTS "interaction_messages_tenant_id_platform_idx" ON "interaction_messages"("tenant_id", "platform");
CREATE INDEX IF NOT EXISTS "interaction_messages_tenant_id_intent_idx" ON "interaction_messages"("tenant_id", "intent");
CREATE INDEX IF NOT EXISTS "interaction_messages_tenant_id_occurred_at_idx" ON "interaction_messages"("tenant_id", "occurred_at");

DO $$ BEGIN
  ALTER TABLE "interaction_messages" ADD CONSTRAINT "interaction_messages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "interaction_replies" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "created_by" TEXT,
    "draft" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "compliance_level" TEXT NOT NULL,
    "compliance_hits" JSONB NOT NULL DEFAULT '[]',
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "copied_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "interaction_replies_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "interaction_replies_tenant_id_message_id_idx" ON "interaction_replies"("tenant_id", "message_id");

DO $$ BEGIN
  ALTER TABLE "interaction_replies" ADD CONSTRAINT "interaction_replies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "interaction_replies" ADD CONSTRAINT "interaction_replies_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "interaction_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
