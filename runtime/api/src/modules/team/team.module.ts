import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TeamService } from './team.service';
import { TeamController } from './team.controller';
import { RecordingTeamInviteMailer, TEAM_INVITE_MAILER } from './team-invite.mailer';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET') || 'team-module-test-secret',
        signOptions: { expiresIn: 60 * 60 * 24 * 7 },
      }),
    }),
  ],
  providers: [
    TeamService,
    // 默认只记录邀请，不发邮件、不访问网络。测试可以换成同一个令牌的替身。
    { provide: TEAM_INVITE_MAILER, useClass: RecordingTeamInviteMailer },
  ],
  controllers: [TeamController],
  exports: [TeamService],
})
export class TeamModule {}
