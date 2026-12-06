import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JobRun, JobRunSchema } from './job-run.schema.js';
import { JobRunsService } from './job-runs.service.js';

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: JobRun.name, schema: JobRunSchema }])],
  providers: [JobRunsService],
  exports: [JobRunsService],
})
export class JobsModule {}
