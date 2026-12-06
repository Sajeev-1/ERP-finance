import {
  Injectable,
  StreamableFile,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { PaginatedResult } from '../dto/pagination.dto.js';

/** Wraps every JSON response as `{ data }` or `{ data, meta }` for paginated lists. */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((result: unknown) => {
        if (result instanceof StreamableFile) return result;
        if (result instanceof PaginatedResult) {
          return {
            data: result.items,
            meta: {
              total: result.total,
              page: result.page,
              limit: result.limit,
              pages: Math.max(1, Math.ceil(result.total / result.limit)),
            },
          };
        }
        return { data: result ?? null };
      }),
    );
  }
}
