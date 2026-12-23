import { IsOptional, IsString, Length } from 'class-validator';

export class VerifyMfaDto {
  @IsString()
  @Length(6, 12)
  code: string;
}

export class EnableMfaDto {
  @IsString()
  @Length(6, 12)
  verificationCode: string;
}

export class SetupMfaDto {
  @IsOptional()
  @IsString()
  method?: string;
}

export class ConfirmPasswordDto {
  @IsOptional()
  @IsString()
  confirmPassword?: string;
}
