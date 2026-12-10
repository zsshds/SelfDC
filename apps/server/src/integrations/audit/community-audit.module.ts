import { Global, Module } from '@nestjs/common';
import { AUDIT_SERVICE } from './audit.service';
import { CommunityAuditService } from './community-audit.service';

/**
 * Open-source replacement for the EE audit module. Provides the AUDIT_SERVICE
 * token used by the OSS services with an implementation that persists rows to
 * the `audit` table.
 */
@Global()
@Module({
  providers: [
    {
      provide: AUDIT_SERVICE,
      useClass: CommunityAuditService,
    },
  ],
  exports: [AUDIT_SERVICE],
})
export class CommunityAuditModule {}
