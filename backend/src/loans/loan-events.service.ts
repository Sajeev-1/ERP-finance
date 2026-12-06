import { Injectable, Logger } from '@nestjs/common';
import type { Types } from 'mongoose';

export interface RepaymentEvent {
  loanId: Types.ObjectId;
  repaymentId: Types.ObjectId;
  amountCents: number;
  paymentDate: Date;
}

export interface LoanEventMap {
  'repayment.posted': RepaymentEvent;
  'repayment.reversed': RepaymentEvent;
  'arrears.completed': { businessDate: Date };
}

type Handler<T> = (payload: T) => Promise<unknown>;

/**
 * Minimal in-process event hub (lets collections react to lending events
 * without a circular module import). Emit only after the originating
 * transaction has committed; handler failures are logged and never undo the
 * business operation.
 */
@Injectable()
export class LoanEventsService {
  private readonly logger = new Logger(LoanEventsService.name);
  private readonly handlers = new Map<keyof LoanEventMap, Handler<never>[]>();

  on<K extends keyof LoanEventMap>(event: K, handler: Handler<LoanEventMap[K]>): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(event, list);
  }

  async emit<K extends keyof LoanEventMap>(event: K, payload: LoanEventMap[K]): Promise<void> {
    for (const handler of (this.handlers.get(event) ?? []) as Handler<LoanEventMap[K]>[]) {
      try {
        await handler(payload);
      } catch (err) {
        this.logger.warn({ err }, `Handler for ${event} failed`);
      }
    }
  }
}
