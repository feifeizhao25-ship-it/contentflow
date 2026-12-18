-- 视频秒数余额、订单和生成任务。与会员令牌、图片额度分开。
CREATE TABLE IF NOT EXISTS "video_orders" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "order_no" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "amount_cny" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "payment_mode" TEXT NOT NULL DEFAULT 'mock',
    "payment_notice" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'paid',
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "video_orders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "video_orders_order_no_key" ON "video_orders"("order_no");
CREATE INDEX IF NOT EXISTS "video_orders_tenant_id_created_at_idx" ON "video_orders"("tenant_id", "created_at");

CREATE TABLE IF NOT EXISTS "video_credit_lots" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT,
    "order_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "seconds_total" INTEGER NOT NULL,
    "seconds_left" INTEGER NOT NULL,
    "price_cny" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "video_credit_lots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "video_credit_lots_tenant_id_expires_at_idx" ON "video_credit_lots"("tenant_id", "expires_at");

CREATE TABLE IF NOT EXISTS "video_jobs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "content_id" TEXT,
    "platform" TEXT,
    "prompt" TEXT NOT NULL,
    "duration_seconds" INTEGER NOT NULL,
    "aspect_ratio" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_task_id" TEXT,
    "video_url" TEXT,
    "poster_url" TEXT,
    "ai_generated_label" TEXT NOT NULL,
    "cost_cny" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "seconds_charged" INTEGER NOT NULL DEFAULT 0,
    "price_cny" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "video_jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "video_jobs_tenant_id_created_at_idx" ON "video_jobs"("tenant_id", "created_at");
CREATE INDEX IF NOT EXISTS "video_jobs_tenant_id_content_id_idx" ON "video_jobs"("tenant_id", "content_id");
