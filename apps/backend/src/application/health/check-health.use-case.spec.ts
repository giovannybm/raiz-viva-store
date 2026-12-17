import { DatabaseUnavailableError } from '../../domain/errors/domain.error';
import type { DatabaseHealthPort } from '../../domain/ports/database-health.port';
import { CheckHealthUseCase } from './check-health.use-case';

describe('CheckHealthUseCase', () => {
  it('returns ok health payload when dbHealth.ping() resolves to true', async () => {
    const dbHealth: jest.Mocked<DatabaseHealthPort> = {
      ping: jest.fn().mockResolvedValue(true),
    };
    const useCase = new CheckHealthUseCase(dbHealth);

    const result = await useCase.execute();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe('ok');
      expect(result.value.database).toBe('up');
      expect(typeof result.value.timestamp).toBe('string');
    }
  });

  it('returns err(DatabaseUnavailableError) when dbHealth.ping() resolves to false', async () => {
    const dbHealth: jest.Mocked<DatabaseHealthPort> = {
      ping: jest.fn().mockResolvedValue(false),
    };
    const useCase = new CheckHealthUseCase(dbHealth);

    const result = await useCase.execute();

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(DatabaseUnavailableError);
      expect(result.error.message).toBe('PostgreSQL health check failed');
    }
  });

  it('returns err(DatabaseUnavailableError) when dbHealth.ping() rejects', async () => {
    const dbHealth: jest.Mocked<DatabaseHealthPort> = {
      ping: jest.fn().mockRejectedValue(new Error('connection refused')),
    };
    const useCase = new CheckHealthUseCase(dbHealth);

    const result = await useCase.execute();

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(DatabaseUnavailableError);
      expect(result.error.message).toBe('PostgreSQL health check failed');
    }
  });
});
