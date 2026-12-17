import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorEnvelope } from '@raiz-viva/shared';
import { DomainError } from '../../../domain/errors/domain.error';

interface HttpRequestLike {
  originalUrl?: string;
  url?: string;
}

interface HttpResponseLike {
  status(code: number): {
    json(body: unknown): unknown;
  };
}

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(DomainExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<HttpResponseLike>();
    const request = ctx.getRequest<HttpRequestLike>();

    const timestamp = new Date().toISOString();
    const path = request?.originalUrl ?? request?.url ?? '';

    if (exception instanceof DomainError) {
      const envelope: ApiErrorEnvelope = {
        statusCode: exception.httpStatus,
        code: exception.code,
        message: exception.message,
        ...(exception.details !== undefined ? { details: exception.details } : {}),
        timestamp,
        path,
      };
      response.status(exception.httpStatus).json(envelope);
      return;
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();

      if (
        statusCode === HttpStatus.BAD_REQUEST &&
        typeof rawResponse === 'object' &&
        rawResponse !== null &&
        Array.isArray((rawResponse as { message?: unknown }).message)
      ) {
        const envelope: ApiErrorEnvelope = {
          statusCode: HttpStatus.BAD_REQUEST,
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: (rawResponse as { message: unknown[] }).message,
          timestamp,
          path,
        };
        response.status(HttpStatus.BAD_REQUEST).json(envelope);
        return;
      }

      const safeMessage =
        typeof rawResponse === 'string'
          ? rawResponse
          : typeof rawResponse === 'object' &&
              rawResponse !== null &&
              typeof (rawResponse as { message?: unknown }).message === 'string'
            ? (rawResponse as { message: string }).message
            : exception.message;

      const statusName = HttpStatus[statusCode] ?? 'HTTP_ERROR';
      response.status(statusCode).json({
        statusCode,
        code: statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : statusName,
        message: statusCode >= 500 ? 'Internal server error' : safeMessage,
        timestamp,
        path,
      });
      return;
    }

    this.logger.error(
      'Unhandled exception captured by DomainExceptionFilter',
      exception instanceof Error ? exception.stack : String(exception),
    );

    const envelope: ApiErrorEnvelope = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      timestamp,
      path,
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(envelope);
  }
}
