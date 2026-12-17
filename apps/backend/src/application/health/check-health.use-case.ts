import { Inject, Injectable } from '@nestjs/common';
import type { HealthResponseDto } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import { DatabaseUnavailableError } from '../../domain/errors/domain.error';
import {
  DATABASE_HEALTH_PORT,
  type DatabaseHealthPort,
} from '../../domain/ports/database-health.port';

@Injectable()
export class CheckHealthUseCase {
  constructor(
    @Inject(DATABASE_HEALTH_PORT)
    private readonly dbHealth: DatabaseHealthPort,
  ) {}

  async execute(): Promise<Result<HealthResponseDto, DatabaseUnavailableError>> {
    try {
      const isHealthy = await this.dbHealth.ping();

      if (!isHealthy) {
        return err(new DatabaseUnavailableError('PostgreSQL health check failed'));
      }

      return ok({
        status: 'ok',
        database: 'up',
        timestamp: new Date().toISOString(),
      });
    } catch {
      return err(new DatabaseUnavailableError('PostgreSQL health check failed'));
    }
  }
}
