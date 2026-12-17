import { Global, Module } from '@nestjs/common';
import { PrismaHealthAdapter } from './prisma-health.adapter';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, PrismaHealthAdapter],
  exports: [PrismaService, PrismaHealthAdapter],
})
export class PrismaModule {}
