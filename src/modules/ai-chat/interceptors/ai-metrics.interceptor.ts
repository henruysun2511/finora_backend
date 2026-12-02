// src/modules/ai-chat/interceptors/ai-metrics.interceptor.ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observable } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';
import { AiMetricsService } from '../services/ai-metrics.service';

@Injectable()
export class AiMetricsInterceptor implements NestInterceptor {
  constructor(private readonly aiMetrics: AiMetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (!this.aiMetrics.isEnabled()) {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const rawCaseId =
      req?.headers?.['x-eval-case-id'] ||
      req?.headers?.['X-Eval-Case-Id'] ||
      undefined;
    const caseId = rawCaseId ? String(rawCaseId).trim() : undefined;

    const turnId = randomUUID();
    let statusCode = 200;

    return new Observable((subscriber) => {
      this.aiMetrics
        .runWithContext(
          {
            turnId,
            caseId,
            startTime: Date.now(),
          },
          async () => {
            const subscription = next
              .handle()
              .pipe(
                tap({
                  next: () => {
                    const res = context.switchToHttp().getResponse();
                    statusCode = res?.statusCode || 200;
                  },
                  error: (err) => {
                    statusCode = err?.status || err?.statusCode || 500;
                  },
                }),
                finalize(() => {
                  this.aiMetrics.completeTurn(statusCode);
                }),
              )
              .subscribe(subscriber);

            return () => subscription.unsubscribe();
          },
        )
        .catch((err) => subscriber.error(err));
    });
  }
}
