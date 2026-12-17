import { Injectable } from '@nestjs/common';
import type { DatabaseHealthPort } from '../../domain/ports/database-health.port';
import { PrismaService } from './prisma.service';

@Injectable()
export class PrismaHealthAdapter implements DatabaseHealthPort {
  constructor(private readonly prisma: PrismaService) {}

  async ping(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
