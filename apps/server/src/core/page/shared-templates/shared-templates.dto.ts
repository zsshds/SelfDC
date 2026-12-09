import { IsOptional, IsUUID } from 'class-validator';

export class PublishSharedTemplateDto {
  @IsUUID()
  pageId: string;
}

export class SharedTemplateIdDto {
  @IsUUID()
  templateId: string;
}

export class CreateFromSharedTemplateDto extends SharedTemplateIdDto {
  @IsUUID()
  spaceId: string;

  @IsOptional()
  @IsUUID()
  parentPageId?: string;
}
