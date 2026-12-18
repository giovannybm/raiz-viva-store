import { jest } from '@jest/globals';
import { stubGlobal, unstubAllGlobals, stubEnv, unstubAllEnvs } from '@/test/stubs';
import {
  CardTokenizationError,
  tokenizeCard,
  type TokenizeCardInput,
} from './payment-tokenization.api';

const SAMPLE_INPUT: TokenizeCardInput = {
  number: '4242 4242 4242 4242',
  cvc: ' 123 ',
  expMonth: ' 08 ',
  expYear: ' 29 ',
  cardHolder: ' Sofia Vargas ',
};

describe('payment-tokenization.api', () => {
  beforeEach(() => {
    stubEnv('VITE_PAYMENT_GATEWAY_URL', 'https://sandbox.gateway.test/v1/');
    stubEnv('VITE_PAYMENT_PUBLIC_KEY', 'pub_test_synthetic_key');
  });

  afterEach(() => {
    unstubAllGlobals();
    unstubAllEnvs();
  });

  it('throws CONFIG_MISSING when gateway URL or public key is missing', async () => {
    stubEnv('VITE_PAYMENT_GATEWAY_URL', '');
    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      name: 'CardTokenizationError',
      code: 'CONFIG_MISSING',
    });

    stubEnv('VITE_PAYMENT_GATEWAY_URL', 'https://sandbox.gateway.test/v1');
    stubEnv('VITE_PAYMENT_PUBLIC_KEY', '   ');
    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      name: 'CardTokenizationError',
      code: 'CONFIG_MISSING',
    });
  });

  it('maps 400 and 422 gateway responses to INVALID_CARD', async () => {
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockResolvedValueOnce(new Response('{}', { status: 422 }));
    stubGlobal('fetch', fetchMock);

    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      code: 'INVALID_CARD',
    });
    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      code: 'INVALID_CARD',
    });
  });

  it('maps 500 responses, network errors, and malformed JSON to NETWORK', async () => {
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Server Error', { status: 500 }))
      .mockRejectedValueOnce(new TypeError('Network down'))
      .mockResolvedValueOnce(new Response('not-json', { status: 201 }));
    stubGlobal('fetch', fetchMock);

    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      code: 'NETWORK',
    });
    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      code: 'NETWORK',
    });
    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      code: 'NETWORK',
    });
  });

  it('maps responses missing data.id to INVALID_CARD', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ data: { id: '   ', brand: 'VISA' } }), {
          status: 201,
        }),
      ),
    );
    stubGlobal('fetch', fetchMock);

    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toBeInstanceOf(
      CardTokenizationError,
    );
    await expect(tokenizeCard(SAMPLE_INPUT)).rejects.toMatchObject({
      code: 'INVALID_CARD',
    });
  });

  it('posts trimmed card fields directly to gateway and returns { token, brand, lastFour } without logging PAN/CVC', async () => {
    const consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: ' tok_test_card_98765 ',
            brand: 'VISA',
            last_four: '4242',
          },
        }),
        { status: 201 },
      ),
    );
    stubGlobal('fetch', fetchMock);

    const result = await tokenizeCard(SAMPLE_INPUT);

    expect(result).toEqual({
      token: 'tok_test_card_98765',
      brand: 'VISA',
      lastFour: '4242',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://sandbox.gateway.test/v1/tokens/cards');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Authorization: 'Bearer pub_test_synthetic_key',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      number: '4242424242424242',
      cvc: '123',
      exp_month: '08',
      exp_year: '29',
      card_holder: 'Sofia Vargas',
    });

    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    consoleLogSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it('omits optional brand and lastFour when not returned as non-empty strings', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: 'tok_test_minimal',
            brand: '',
            last_four: null,
          },
        }),
        { status: 201 },
      ),
    );
    stubGlobal('fetch', fetchMock);

    const result = await tokenizeCard(SAMPLE_INPUT);
    expect(result).toEqual({ token: 'tok_test_minimal' });
  });
});
