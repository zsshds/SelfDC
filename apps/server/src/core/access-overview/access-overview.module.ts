import { Module } from '@nestjs/common';
import {
  GroupAccessController,
  UserAccessController,
} from './access-overview.controller';
import { AccessOverviewService } from './access-overview.service';

@Module({
  controllers: [UserAccessController, GroupAccessController],
  providers: [AccessOverviewService],
})
export class AccessOverviewModule {}
