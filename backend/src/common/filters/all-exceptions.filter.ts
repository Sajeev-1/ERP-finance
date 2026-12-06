import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Error as MongooseError, mongo } from 'mongoose';

interface ErrorBody {
  statusCode: number;
  message: string;
  code?: string;
  errors?: unknown;
  requestId?: string;
  path: string;
  timestamp: string;
}

/**
 * Converts every error into a consistent JSON body. Internal details (stack
 * traces, driver messages, connection strings) never reach the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string }>();
    const res = ctx.getResponse<Response>();

    const body: ErrorBody = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      requestId: req.id ? String(req.id) : undefined,
      path: req.originalUrl?.split('?')[0] ?? req.url,
      timestamp: new Date().toISOString(),
    };

    if (exception instanceof HttpException) {
      body.statusCode = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') {
        body.message = response;
      } else {
        const r = response as { message?: string | string[]; code?: string; errors?: unknown };
        if (Array.isArray(r.message)) {
          body.message = 'Validation failed';
          body.errors = r.message;
        } else {
          body.message = r.message ?? exception.message;
        }
        if (r.code) body.code = r.code;
        if (r.errors) body.errors = r.errors;
      }
    } else if (exception instanceof mongo.MongoServerError && exception.code === 11000) {
      body.statusCode = HttpStatus.CONFLICT;
      const fields = Object.keys((exception as { keyValue?: Record<string, unknown> }).keyValue ?? {});
      body.message = fields.length
        ? `A record with the same ${fields.join(', ')} already exists`
        : 'Duplicate record';
      body.code = 'DUPLICATE';
    } else if (exception instanceof MongooseError.ValidationError) {
      body.statusCode = HttpStatus.BAD_REQUEST;
      body.message = 'Validation failed';
      body.errors = Object.values(exception.errors).map((e) => e.message);
    } else if (exception instanceof MongooseError.CastError) {
      body.statusCode = HttpStatus.BAD_REQUEST;
      body.message = `Invalid value for ${exception.path}`;
    }

    if (body.statusCode >= 500) {
      this.logger.error(
        { err: exception, requestId: body.requestId, path: body.path },
        exception instanceof Error ? exception.message : 'Unhandled error',
      );
    }

    res.status(body.statusCode).json(body);
  }
}
