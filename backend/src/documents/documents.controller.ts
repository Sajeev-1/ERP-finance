import { Body, Controller, Delete, Get, Param, Post, Query, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { DocumentsService, type UploadedFileLike } from './documents.service.js';
import { DocumentQueryDto, UploadDocumentDto } from './dto/document.dto.js';

@ApiTags('Documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post()
  @SkipAudit()
  @RequirePermissions('documents.upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'entityType', 'entityId', 'category'],
      properties: {
        file: { type: 'string', format: 'binary' },
        entityType: { type: 'string' },
        entityId: { type: 'string' },
        category: { type: 'string' },
        description: { type: 'string' },
      },
    },
  })
  upload(@Body() dto: UploadDocumentDto, @UploadedFile() file: UploadedFileLike | undefined, @CurrentUser() user: AuthUser) {
    return this.documents.upload(dto, file, user);
  }

  @Get()
  @RequirePermissions('documents.read')
  list(@Query() query: DocumentQueryDto, @CurrentUser() user: AuthUser) {
    return this.documents.list(query.entityType, query.entityId, user);
  }

  @Get(':id/download')
  @RequirePermissions('documents.read')
  async download(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    const { doc, stream } = await this.documents.open(id, user);
    return new StreamableFile(stream, {
      type: doc.mimeType,
      length: doc.sizeBytes,
      disposition: `attachment; filename="${doc.originalName.replace(/"/g, '')}"`,
    });
  }

  @Delete(':id')
  @SkipAudit()
  @RequirePermissions('documents.delete')
  remove(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.documents.remove(id, user);
  }
}
