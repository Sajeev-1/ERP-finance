import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PermissionsController } from './permissions.controller.js';
import { Permission, PermissionSchema } from './schemas/permission.schema.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Permission.name, schema: PermissionSchema }])],
  controllers: [PermissionsController],
  exports: [MongooseModule],
})
export class PermissionsModule {}
