import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import {
  DomainError,
  InsufficientStockError,
} from '../../../domain/errors/domain.error';
import { DomainExceptionFilter } from './domain-exception.filter';

describe('DomainExceptionFilter', () => {
  let filter: DomainExceptionFilter;
  let mockStatus: jest.Mock;
  let mockJson: jest.Mock;
  let mockHost: ArgumentsHost;

  function createHost(request: { originalUrl?: string; url?: string } | undefined) {
    return {
      switchToHttp: () => ({
        getResponse: () => ({ status: mockStatus }),
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;
  }

  beforeEach(() => {
    filter = new DomainExceptionFilter();
    mockJson = jest.fn();
    mockStatus = jest.fn().mockReturnValue({ json: mockJson });
    mockHost = createHost({ url: '/api/v1/checkout' });
  });

  it('serializes DomainError (InsufficientStockError) as 409 with code, message, and details', () => {
    const error = new InsufficientStockError('Only 2 units available', {
      productId: 'prod-123',
      available: 2,
    });

    filter.catch(error, mockHost);

    expect(mockStatus).toHaveBeenCalledWith(409);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 409,
        code: 'INSUFFICIENT_STOCK',
        message: 'Only 2 units available',
        details: { productId: 'prod-123', available: 2 },
        path: '/api/v1/checkout',
        timestamp: expect.any(String),
      }),
    );
  });

  it('omits details when DomainError.details is undefined and prefers originalUrl or falls back to empty path', () => {
    const error = new DomainError('PRODUCT_NOT_FOUND', 404, 'Missing resource');

    filter.catch(error, createHost({ originalUrl: '/api/v1/products/abc' }));
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 404,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Missing resource',
        path: '/api/v1/products/abc',
      }),
    );
    expect(mockJson.mock.calls[0][0]).not.toHaveProperty('details');

    filter.catch(error, createHost(undefined));
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: '',
      }),
    );
  });

  it('serializes ValidationPipe BadRequestException string arrays as 400 VALIDATION_ERROR', () => {
    const validationError = new BadRequestException({
      statusCode: 400,
      message: ['email must be an email'],
      error: 'Bad Request',
    });

    filter.catch(validationError, mockHost);

    expect(mockStatus).toHaveBeenCalledWith(400);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: ['email must be an email'],
        path: '/api/v1/checkout',
        timestamp: expect.any(String),
      }),
    );
  });

  it('serializes 4xx HttpException with string response, single-string object message, and fallback exception.message', () => {
    filter.catch(new HttpException('Direct string error', HttpStatus.FORBIDDEN), mockHost);
    expect(mockStatus).toHaveBeenLastCalledWith(403);
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Direct string error',
      }),
    );

    filter.catch(
      new HttpException({ message: 'Object string error' }, HttpStatus.NOT_FOUND),
      mockHost,
    );
    expect(mockStatus).toHaveBeenLastCalledWith(404);
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Object string error',
      }),
    );

    filter.catch(
      new HttpException({ reason: 'no-message-field' }, HttpStatus.CONFLICT),
      mockHost,
    );
    expect(mockStatus).toHaveBeenLastCalledWith(409);
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Http Exception',
      }),
    );
  });

  it('sanitizes 5xx HttpException and falls back to HTTP_ERROR for unknown status codes', () => {
    filter.catch(
      new HttpException('Sensitive DB connection error', HttpStatus.BAD_GATEWAY),
      mockHost,
    );
    expect(mockStatus).toHaveBeenLastCalledWith(502);
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 502,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
      }),
    );

    filter.catch(new HttpException('Custom teapot variant', 499), mockHost);
    expect(mockStatus).toHaveBeenLastCalledWith(499);
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 499,
        code: 'HTTP_ERROR',
        message: 'Custom teapot variant',
      }),
    );
  });

  it('sanitizes unknown errors and non-Error thrown primitives as 500 INTERNAL_SERVER_ERROR', () => {
    const rawError = new Error('PrismaClientKnownRequestError: raw SQL details');

    filter.catch(rawError, mockHost);

    expect(mockStatus).toHaveBeenCalledWith(500);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        path: '/api/v1/checkout',
        timestamp: expect.any(String),
      }),
    );

    const payload = JSON.stringify(mockJson.mock.calls[0][0]);
    expect(payload).not.toContain('PrismaClientKnownRequestError');
    expect(payload).not.toContain('raw SQL');
    expect(payload).not.toContain('stack');

    filter.catch('string-error', mockHost);
    expect(mockStatus).toHaveBeenLastCalledWith(500);
    expect(mockJson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
      }),
    );
  });
});
