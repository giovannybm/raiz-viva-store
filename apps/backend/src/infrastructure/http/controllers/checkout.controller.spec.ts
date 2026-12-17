import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import type { GetPaymentAcceptanceUseCase } from '../../../application/checkout/get-payment-acceptance.use-case';
import type { ProcessCheckoutUseCase } from '../../../application/checkout/process-checkout.use-case';
import { err, ok } from '../../../domain/common/result';
import {
  DomainError,
  PaymentGatewayUnavailableError,
} from '../../../domain/errors/domain.error';
import { CreateCheckoutDto } from '../dto/create-checkout.dto';
import { CheckoutController } from './checkout.controller';

const VALID_UUID_V4 = 'A1B2C3D4-E5F6-4A7B-8C9D-0E1F2A3B4C5D';

const sampleResult = {
  transactionId: '11111111-1111-4111-8111-111111111111',
  reference: 'RV-TEST-001',
  status: 'APPROVED',
} as CheckoutResultDto;

describe('CheckoutController & CreateCheckoutDto', () => {
  function createController() {
    const getPaymentAcceptance = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<GetPaymentAcceptanceUseCase>;

    const processCheckout = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<ProcessCheckoutUseCase>;

    const controller = new CheckoutController(
      getPaymentAcceptance,
      processCheckout,
    );

    return { controller, getPaymentAcceptance, processCheckout };
  }

  it('extracts Idempotency-Key from req.headers fallback when req.rawHeaders is absent', async () => {
    const { controller, processCheckout } = createController();
    processCheckout.execute.mockResolvedValue(ok(sampleResult));
    const setHeader = jest.fn();

    const dto = {} as CreateCheckoutDto;
    const result = await controller.checkout(
      {
        headers: { 'idempotency-key': VALID_UUID_V4 },
        res: { setHeader },
      },
      dto,
    );

    expect(result).toBe(sampleResult);
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(processCheckout.execute).toHaveBeenCalledWith(
      dto,
      VALID_UUID_V4.toLowerCase(),
    );
  });

  it('throws 400 VALIDATION_ERROR when req.rawHeaders is absent and idempotency-key header is missing or non-string', async () => {
    const { controller, processCheckout } = createController();
    const dto = {} as CreateCheckoutDto;

    await expect(
      controller.checkout({ headers: {} }, dto),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      httpStatus: 400,
    });

    await expect(
      controller.checkout(
        { headers: { 'idempotency-key': [VALID_UUID_V4] } },
        dto,
      ),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      httpStatus: 400,
    });

    expect(processCheckout.execute).not.toHaveBeenCalled();
  });

  it('throws DomainError when getPaymentAcceptance.execute() returns err', async () => {
    const { controller, getPaymentAcceptance } = createController();
    const gatewayError = new PaymentGatewayUnavailableError(
      'Acceptance fetch failed',
    );
    getPaymentAcceptance.execute.mockResolvedValue(err(gatewayError));

    await expect(controller.acceptance()).rejects.toBe(gatewayError);
  });

  it('throws DomainError when processCheckout.execute() returns err', async () => {
    const { controller, processCheckout } = createController();
    const domainError = new DomainError('INSUFFICIENT_STOCK', 409, 'Conflict');
    processCheckout.execute.mockResolvedValue(err(domainError));

    await expect(
      controller.checkout(
        { headers: { 'idempotency-key': VALID_UUID_V4 } },
        {} as CreateCheckoutDto,
      ),
    ).rejects.toBe(domainError);
  });

  it('CreateCheckoutDto Trim transform leaves non-string values untouched for class-validator to reject', async () => {
    const instance = plainToInstance(CreateCheckoutDto, {
      items: [
        {
          productId: '22222222-2222-4222-8222-222222222222',
          quantity: 1,
        },
      ],
      customer: {
        fullName: 12345,
        email: '  shopper@example.test  ',
        phone: '  3001234567  ',
      },
      delivery: {
        address: '  Calle 10 # 20-30  ',
        city: '  Bogotá  ',
        department: '  Bogotá  ',
      },
      cardToken: '  tok_test_abc123  ',
      installments: 1,
      acceptanceToken: '  acc_token  ',
      acceptPersonalAuth: '  auth_token  ',
    });

    expect(instance.customer.fullName).toBe(12345);
    expect(instance.customer.email).toBe('shopper@example.test');
    expect(instance.cardToken).toBe('tok_test_abc123');

    const errors = await validate(instance);
    const customerErrors = errors.find((e) => e.property === 'customer');
    expect(customerErrors).toBeDefined();
    expect(
      customerErrors?.children?.some((child) => child.property === 'fullName'),
    ).toBe(true);
  });
});
