-- 成本台账按人民币记账（第3轮实测：cost_est_usd 65 条全为 0）
ALTER TABLE "cost_ledger" ADD COLUMN IF NOT EXISTS "cost_est_cny" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "cost_ledger" ADD COLUMN IF NOT EXISTS "model_name" TEXT;
