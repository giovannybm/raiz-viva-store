import 'reflect-metadata';
import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './infrastructure/http/filters/domain-exception.filter';
import { createHttpMetrics } from './infrastructure/observability/http-metrics';
import { initPyroscope } from './infrastructure/observability/pyroscope';
import { RequestLoggingInterceptor } from './infrastructure/observability/structured-logger';

export function configureApp(app: INestApplication): void {
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          scriptSrc: ["'self'", "'unsafe-inline'"],
        },
      },
    }),
  );

  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new DomainExceptionFilter());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Raíz Viva — Tienda Naturista API')
    .setDescription(
      'API de catálogo y compra como invitado. Los importes se expresan en centavos de COP e incluyen IVA. Para pagar, consulta los términos, tokeniza la tarjeta directamente con la pasarela y envía únicamente el token. No envíes números de tarjeta ni CVC a esta API. Importa /api/docs-json en Postman.',
    )
    .setVersion('1.0')
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, documentFactory, {
    swaggerOptions: { persistAuthorization: false, displayRequestDuration: true },
    customSiteTitle: 'Raíz Viva — API',
  });
}

async function bootstrap(): Promise<void> {
  initPyroscope();
  const app = await NestFactory.create(AppModule);
  const metricsPort = Number(process.env.METRICS_PORT ?? 0);
  const metrics = metricsPort ? createHttpMetrics() : undefined;
  if (metrics) app.use(metrics.middleware);
  configureApp(app);
  const port = Number(process.env.PORT ?? 3000);
  if (metrics) {
    const listener = metrics.createListener();
    app.enableShutdownHooks();
    await new Promise<void>((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(metricsPort, process.env.METRICS_HOST ?? '127.0.0.1', resolve);
    });
    app.getHttpServer().once('close', () => listener.close());
  }
  await app.listen(port, '0.0.0.0');
  Logger.log(`API listening on http://127.0.0.1:${port}/api/v1`, 'Bootstrap');
}

if (require.main === module) {
  void bootstrap();
}
