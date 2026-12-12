import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MAX_REGISTRATION_KEYS_PER_REQUEST,
  MAX_REGISTRATION_KEY_DAYS,
  MIN_REGISTRATION_KEYS_PER_REQUEST,
} from '../../auth/services/registration-key.service';

export class GenerateRegistrationKeysDto {
  @IsOptional()
  @IsInt()
  @Min(MIN_REGISTRATION_KEYS_PER_REQUEST)
  @Max(MAX_REGISTRATION_KEYS_PER_REQUEST)
  count?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_REGISTRATION_KEY_DAYS)
  expiresInDays?: number;
}
