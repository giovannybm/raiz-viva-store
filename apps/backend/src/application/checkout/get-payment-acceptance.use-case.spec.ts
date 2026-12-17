import { err, ok } from '../../domain/common/result';
import { GatewayTimeoutError, PaymentGatewayUnavailableError } from '../../domain/errors/domain.error';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port';
import { GetPaymentAcceptanceUseCase } from './get-payment-acceptance.use-case';

function setup() {
  const gateway: jest.Mocked<PaymentGatewayPort> = {
    getAcceptanceTokens: jest.fn(),
    getTransactionStatus: jest.fn(),
    createCardTransaction: jest.fn(),
  };
  return { gateway, useCase: new GetPaymentAcceptanceUseCase(gateway) };
}

describe('GetPaymentAcceptanceUseCase', () => {
  it('returns the gateway acceptance DTO in a successful result', async () => {
    const { gateway, useCase } = setup();
    const tokens = {
      acceptanceToken: 'terms', acceptancePermalink: 'https://example.test/terms.pdf',
      personalDataAuthToken: 'privacy', personalDataAuthPermalink: 'https://example.test/privacy.pdf',
    };
    gateway.getAcceptanceTokens.mockResolvedValueOnce(tokens);
    await expect(useCase.execute()).resolves.toEqual(ok(tokens));
    expect(gateway.getAcceptanceTokens).toHaveBeenCalledTimes(1);
  });

  it('preserves existing domain errors', async () => {
    const { gateway, useCase } = setup();
    const error = new GatewayTimeoutError();
    gateway.getAcceptanceTokens.mockRejectedValueOnce(error);
    const result = await useCase.execute();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe(error);
  });

  it('wraps unexpected failures without retaining their diagnostics', async () => {
    const { gateway, useCase } = setup();
    gateway.getAcceptanceTokens.mockRejectedValueOnce(new Error('raw upstream failure'));
    await expect(useCase.execute()).resolves.toEqual(err(new PaymentGatewayUnavailableError()));
  });
});
