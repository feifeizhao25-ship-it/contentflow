import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { PrismaVideoLedger } from './video-ledger';
import { VideoController } from './video.controller';
import { VideoService } from './video.service';

@Module({
  controllers: [VideoController],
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
          },
        });
      },
      inject: [PrismaService, ConfigService],
    },
  ],
  exports: [VideoService],
})
export class VideoModule {}
