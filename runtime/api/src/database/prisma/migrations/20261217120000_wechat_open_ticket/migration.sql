-- 微信开放平台 component_verify_ticket。全站一份，只存密文。不改已有表。
CREATE TABLE IF NOT EXISTS "wechat_open_component_ticket" (
    "id" TEXT NOT NULL,
    "verify_ticket_encrypted" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "wechat_open_component_ticket_pkey" PRIMARY KEY ("id")
);
