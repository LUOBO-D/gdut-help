import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AppUpdateController } from './app-update.controller.js';
import { AppUpdateService } from './app-update.service.js';

@Module({
  imports: [AuthModule],
  controllers: [AppUpdateController],
  providers: [AppUpdateService],
})
export class AppUpdateModule {}
