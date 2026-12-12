import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './services/auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { WorkspaceModule } from '../workspace/workspace.module';
import { SignupService } from './services/signup.service';
import { RegistrationKeyModule } from './registration-key.module';
import { TokenModule } from './token.module';

@Module({
  imports: [TokenModule, WorkspaceModule, RegistrationKeyModule],
  controllers: [AuthController],
  providers: [AuthService, SignupService, JwtStrategy],
  exports: [SignupService, RegistrationKeyModule],
})
export class AuthModule {}
