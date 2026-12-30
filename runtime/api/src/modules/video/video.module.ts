import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { AIModule } from '../ai/ai.module';
import { PrismaVideoLedger } from './video-ledger';
import { VideoController } from './video.controller';
import { VideoMediaController } from './video-media.controller';
import { VideoService } from './video.service';
import { StoryboardService } from './storyboard.service';
import { ClipController } from './clip.controller';
import { ClipService } from './clip.service';
import { PrismaClipStore } from './clip-store';

@Module({
  imports: [
    AIModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ secret: config.get<string>('JWT_SECRET') }),
    }),
  ],
  controllers: [VideoController, VideoMediaController, ClipController],
  providers: [
    {
      provide: VideoService,
      useFactory: (prisma: PrismaService, config: ConfigService) => {
        const read = (key: string) => {
          const value = config.get<string>(key);
          return value === undefined || value === null ? undefined : String(value);
        };
        return new VideoService(new PrismaVideoLedger(prisma), {
          env: {
            NODE_ENV: read('NODE_ENV') ?? process.env.NODE_ENV,
            AI_LOCAL_STUB: read('AI_LOCAL_STUB'),
            MARKET_REGION: read('MARKET_REGION') ?? process.env.MARKET_REGION,
            MINIMAX_CN_API_KEY: read('MINIMAX_CN_API_KEY'),
            MINIMAX_INTL_API_KEY: read('MINIMAX_INTL_API_KEY'),
            MINIMAX_VIDEO_API_BASE: read('MINIMAX_VIDEO_API_BASE'),
            MINIMAX_VIDEO_MODEL: read('MINIMAX_VIDEO_MODEL'),
            VIDEO_DAILY_COST_CAP_CNY: read('VIDEO_DAILY_COST_CAP_CNY'),
            VIDEO_STORE_DIR: read('VIDEO_STORE_DIR'),
            VIDEO_PUBLIC_BASE_URL: read('VIDEO_PUBLIC_BASE_URL'),
            VIDEO_MAX_BYTES: read('VIDEO_MAX_BYTES'),
            VIDEO_DOWNLOAD_TIMEOUT_MS: read('VIDEO_DOWNLOAD_TIMEOUT_MS'),
            MEDIA_PUBLIC_BASE_URL: read('MEDIA_PUBLIC_BASE_URL'),
            ALIYUN_OSS_ACCESS_KEY_ID: read('ALIYUN_OSS_ACCESS_KEY_ID'),
            ALIYUN_OSS_ACCESS_KEY_SECRET: read('ALIYUN_OSS_ACCESS_KEY_SECRET'),
            ALIYUN_OSS_BUCKET: read('ALIYUN_OSS_BUCKET'),
            ALIYUN_OSS_ENDPOINT: read('ALIYUN_OSS_ENDPOINT'),
            ALIYUN_OSS_REGION: read('ALIYUN_OSS_REGION'),
            ALIYUN_OSS_PUBLIC_BASE_URL: read('ALIYUN_OSS_PUBLIC_BASE_URL'),
            ALIYUN_OSS_PREFIX: read('ALIYUN_OSS_PREFIX'),
          },
        });
      },
      inject: [PrismaService, ConfigService],
    },
    StoryboardService,
    {
      provide: ClipService,
      useFactory: (prisma: PrismaService, config: ConfigService) => {
        const read = (key: string) => {
          const value = config.get<string>(key);
          return value === undefined || value === null ? undefined : String(value);
        };
        return new ClipService(new PrismaClipStore(prisma), new PrismaVideoLedger(prisma), {
          env: {
            NODE_ENV: read('NODE_ENV') ?? process.env.NODE_ENV,
            AI_LOCAL_STUB: read('AI_LOCAL_STUB'),
            MINIMAX_CN_API_KEY: read('MINIMAX_CN_API_KEY'),
            CLIP_DAILY_COST_CAP_CNY: read('CLIP_DAILY_COST_CAP_CNY'),
            CLIP_STT_CNY_PER_MINUTE: read('CLIP_STT_CNY_PER_MINUTE'),
            CLIP_RENDER_CNY_PER_CLIP: read('CLIP_RENDER_CNY_PER_CLIP'),
            CLIP_VIDEO_MAX_BYTES: read('CLIP_VIDEO_MAX_BYTES'),
            VIDEO_MAX_BYTES: read('VIDEO_MAX_BYTES'),
            VIDEO_STORE_DIR: read('VIDEO_STORE_DIR'),
            VIDEO_PUBLIC_BASE_URL: read('VIDEO_PUBLIC_BASE_URL'),
            VIDEO_DOWNLOAD_TIMEOUT_MS: read('VIDEO_DOWNLOAD_TIMEOUT_MS'),
            MEDIA_PUBLIC_BASE_URL: read('MEDIA_PUBLIC_BASE_URL'),
            ALIYUN_OSS_ACCESS_KEY_ID: read('ALIYUN_OSS_ACCESS_KEY_ID'),
            ALIYUN_OSS_ACCESS_KEY_SECRET: read('ALIYUN_OSS_ACCESS_KEY_SECRET'),
            ALIYUN_OSS_BUCKET: read('ALIYUN_OSS_BUCKET'),
            ALIYUN_OSS_ENDPOINT: read('ALIYUN_OSS_ENDPOINT'),
            ALIYUN_OSS_REGION: read('ALIYUN_OSS_REGION'),
            ALIYUN_OSS_PUBLIC_BASE_URL: read('ALIYUN_OSS_PUBLIC_BASE_URL'),
            ALIYUN_OSS_PREFIX: read('ALIYUN_OSS_PREFIX'),
          },
        });
      },
      inject: [PrismaService, ConfigService],
    },
  ],
  exports: [VideoService],
})
export class VideoModule {}
