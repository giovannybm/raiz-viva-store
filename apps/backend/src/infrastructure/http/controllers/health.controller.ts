import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponseDto } from '@raiz-viva/shared';
import { CheckHealthUseCase } from '../../../application/health/check-health.use-case';
import { match } from '../../../domain/common/result';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly checkHealthUseCase: CheckHealthUseCase) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness check (does not query PostgreSQL)' })
  @ApiOkResponse({ description: 'API process is alive' })
  liveness(): { status: 'ok'; timestamp: string } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get()
  @ApiOperation({ summary: 'Verify API and PostgreSQL readiness' })
  @ApiOkResponse({ description: 'API and database are healthy' })
  async check(): Promise<HealthResponseDto> {
    const result = await this.checkHealthUseCase.execute();
    return match(result, {
      ok: (value) => value,
      err: (error) => {
        throw error;
      },
    });
  }
}
