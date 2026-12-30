import { Module } from '@nestjs/common';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
import { OfficialOauthController } from './official-oauth.controller';
import { OfficialOauthService } from './official-oauth.service';
import { TenantModule } from '../tenant/tenant.module';
import { PublishModule } from '../publish/publish.module';

@Module({
  imports: [TenantModule, PublishModule],
  providers: [AccountService, OfficialOauthService],
  controllers: [AccountController, OfficialOauthController],
  exports: [AccountService],
})
export class AccountModule {}
