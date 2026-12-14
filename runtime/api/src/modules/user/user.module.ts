import { Module, forwardRef } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { NotificationController } from './notification.controller';
import { AccountErasureService } from './account-erasure.service';
import { TenantModule } from '../tenant/tenant.module';

@Module({
  imports: [forwardRef(() => TenantModule)],
  providers: [UserService, AccountErasureService],
  controllers: [UserController, NotificationController],
  exports: [UserService],
})
export class UserModule {}
