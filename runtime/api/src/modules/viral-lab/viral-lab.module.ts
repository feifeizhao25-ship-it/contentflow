import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { AIModule } from '../ai/ai.module';
import { AIService } from '../ai/ai.service';
import { ViralLabController } from './viral-lab.controller';
import { ViralLabService } from './viral-lab.service';
import { PrismaViralLabStore } from './viral-lab-store';

@Module({
  imports: [
    AIModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ secret: config.get<string>('JWT_SECRET') }),
    }),
  ],
  controllers: [ViralLabController],
  providers: [
    {
      provide: ViralLabService,
      useFactory: (prisma: PrismaService, config: ConfigService, ai: AIService) => {
        const read = (key: string) => {
          const value = config.get<string>(key);
          return value === undefined || value === null ? undefined : String(value);
        };
        return new ViralLabService(new PrismaViralLabStore(prisma), {
          env: {
            NODE_ENV: read('NODE_ENV') ?? process.env.NODE_ENV,
            AI_LOCAL_STUB: read('AI_LOCAL_STUB'),
            DEEPSEEK_API_KEY: read('DEEPSEEK_API_KEY'),
            FENFAXIA_DEEPSEEK_API_KEY: read('FENFAXIA_DEEPSEEK_API_KEY'),
            DASHSCOPE_API_KEY: read('DASHSCOPE_API_KEY'),
            FENFAXIA_DASHSCOPE_API_KEY: read('FENFAXIA_DASHSCOPE_API_KEY'),
            QWEN_API_KEY: read('QWEN_API_KEY'),
            VIRAL_LAB_DAILY_COST_CAP_CNY: read('VIRAL_LAB_DAILY_COST_CAP_CNY'),
            VIRAL_LAB_DIAGNOSE_CNY: read('VIRAL_LAB_DIAGNOSE_CNY'),
            VIRAL_LAB_REPLICA_CNY_PER_PLATFORM: read('VIRAL_LAB_REPLICA_CNY_PER_PLATFORM'),
          },
          generateText: async (prompt: string) => {
            const result = await ai.generateTextForMarket({ prompt, userText: prompt, maxTokens: 800 });
            return result.content;
          },
        });
      },
      inject: [PrismaService, ConfigService, AIService],
    },
  ],
})
export class ViralLabModule {}
