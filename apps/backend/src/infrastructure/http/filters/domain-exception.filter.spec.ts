import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { InsufficientStockError } from '../../../domain/errors/domain.error';
import { DomainExceptionFilter } from './domain-exception.filter';

describe('DomainExceptionFilter', () => {
  let filter: DomainExceptionFilter;
  let mockStatus: jest.Mock;
  let mockJson: jest.Mock;
  let mockHost: ArgumentsHost;

  beforeEach(() => {
    filter = new DomainExceptionFilter();
    mockJson = jest.fn();
    mockStatus = jest.fn().mockReturnValue({ json: mockJson });

    mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({ status: mockStatus }),
        getRequest: () => ({ url: '/api/v1/checkout' }),
      }),
    } as unknown as ArgumentsHost;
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

  it('sanitizes unknown errors as 500 INTERNAL_SERVER_ERROR without leaking stack or SQL details', () => {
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
  });
});
