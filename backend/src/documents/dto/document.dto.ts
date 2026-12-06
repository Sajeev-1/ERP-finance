import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/decorators/validation.decorators.js';
import { DOCUMENT_CATEGORIES, DOCUMENT_ENTITY_TYPES } from '../document.constants.js';

export class UploadDocumentDto {
  @ApiProperty({ enum: DOCUMENT_ENTITY_TYPES }) @IsIn(DOCUMENT_ENTITY_TYPES) entityType: (typeof DOCUMENT_ENTITY_TYPES)[number];
  @ApiProperty() @IsMongoId() entityId: string;
  @ApiProperty({ enum: DOCUMENT_CATEGORIES }) @IsIn(DOCUMENT_CATEGORIES) category: (typeof DOCUMENT_CATEGORIES)[number];
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(200) description?: string;
}

export class DocumentQueryDto {
  @ApiProperty({ enum: DOCUMENT_ENTITY_TYPES }) @IsIn(DOCUMENT_ENTITY_TYPES) entityType: (typeof DOCUMENT_ENTITY_TYPES)[number];
  @ApiProperty() @IsMongoId() entityId: string;
}
