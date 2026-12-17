import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CheckHealthUseCase } from './application/health/check-health.use-case';
import { DATABASE_HEALTH_PORT } from './domain/ports/database-health.port';
import { validateEnv } from './infrastructure/config/env.validation';
import { HealthController } from './infrastructure/http/controllers/health.controller';
import { CheckoutModule } from './infrastructure/http/modules/checkout.module';
import { ProductsModule } from './infrastructure/http/modules/products.module';
import { PrismaHealthAdapter } from './infrastructure/persistence/prisma-health.adapter';
import { PrismaModule } from './infrastructure/persistence/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    PrismaModule,
    ProductsModule,
    CheckoutModule,
  ],
  controllers: [HealthController],
  providers: [
    CheckHealthUseCase,
    {
      provide: DATABASE_HEALTH_PORT,
      useExisting: PrismaHealthAdapter,
    },
  ],
})
export class AppModule {}
