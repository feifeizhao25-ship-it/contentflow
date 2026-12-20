-- MiniMax 短视频持久化后的文件大小与 MIME，便于素材库展示与排查。
ALTER TABLE "video_jobs" ADD COLUMN IF NOT EXISTS "video_bytes" INTEGER;
ALTER TABLE "video_jobs" ADD COLUMN IF NOT EXISTS "video_mime" TEXT;
