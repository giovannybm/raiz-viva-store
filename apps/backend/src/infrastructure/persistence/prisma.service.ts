import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../../generated/prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly pool: Pool;

  constructor() {
    const parsePositiveInt = (raw: string | undefined, fallback: number): number => {
      const parsed = Number.parseInt(raw ?? '', 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: parsePositiveInt(process.env.DB_POOL_MAX, 10),
      idleTimeoutMillis: parsePositiveInt(process.env.DB_POOL_IDLE_MS, 30_000),
      connectionTimeoutMillis: parsePositiveInt(process.env.DB_POOL_CONN_TIMEOUT_MS, 5_000),
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }
}
