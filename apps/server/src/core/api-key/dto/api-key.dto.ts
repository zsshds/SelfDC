import { IsArray, IsIn, IsISO8601, IsOptional, IsString } from 'class-validator';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';

export class ListApiKeysDto extends PaginationOptions {}

export class CreateApiKeyDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @IsOptional()
  @IsArray()
  @IsIn(['read', 'write'], { each: true })
  scopes?: ('read' | 'write')[];
}

export class UpdateApiKeyDto {
  @IsString()
  apiKeyId: string;

  @IsString()
  name: string;
}

export class RevokeApiKeyDto {
  @IsString()
  apiKeyId: string;
}
