import {
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';

export const TEMPLATE_TITLE_MAX_LENGTH = 512;
export const TEMPLATE_DESCRIPTION_MAX_LENGTH = 2000;
export const TEMPLATE_ICON_MAX_LENGTH = 64;
export const TEMPLATE_CONTENT_MAX_BYTES = 5 * 1024 * 1024;

export class ListTemplatesDto extends PaginationOptions {
  /** Restrict the list to a single space. Omit for every readable template. */
  @IsOptional()
  @IsUUID()
  spaceId?: string;

  /** Space the request was made from; used to surface its templates first. */
  @IsOptional()
  @IsUUID()
  currentSpaceId?: string;
}

export class TemplateIdDto {
  @IsUUID()
  templateId: string;
}

export class CreateTemplateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(TEMPLATE_TITLE_MAX_LENGTH)
  title: string;

  /** Omit or send null for a workspace-wide template. */
  @IsOptional()
  @IsUUID()
  spaceId?: string;
}

export class UpdateTemplateDto {
  @IsUUID()
  templateId: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(TEMPLATE_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TEMPLATE_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TEMPLATE_ICON_MAX_LENGTH)
  icon?: string;

  /** null moves the template to the workspace scope. */
  @IsOptional()
  @IsUUID()
  spaceId?: string | null;

  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;
}

export class ApplyTemplateDto {
  @IsUUID()
  templateId: string;

  /** Revision the client previewed, so an outdated copy is never applied. */
  @IsOptional()
  @IsString()
  templateUpdatedAt?: string;

  @IsOptional()
  @IsObject()
  variableValues?: Record<string, unknown>;

  @IsUUID()
  pageId: string;
}

export class UseTemplateDto {
  @IsUUID()
  templateId: string;

  @IsOptional()
  @IsString()
  templateUpdatedAt?: string;

  @IsOptional()
  @IsObject()
  variableValues?: Record<string, unknown>;

  @IsUUID()
  spaceId: string;

  @IsOptional()
  @IsUUID()
  parentPageId?: string;
}

export class DeleteTemplateDto {
  @IsUUID()
  templateId: string;
}
