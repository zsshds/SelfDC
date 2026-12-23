import { Module } from '@nestjs/common';
import { RegistrationKeyService } from './services/registration-key.service';

/**
 * Standalone module so both the auth flow (verifying keys on signup) and the
 * admin settings endpoint (minting keys) can use the service without creating
 * a circular dependency between AuthModule and WorkspaceModule.
 */
@Module({
  providers: [RegistrationKeyService],
  exports: [RegistrationKeyService],
})
export class RegistrationKeyModule {}
