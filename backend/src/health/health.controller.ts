import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorator/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { TypesenseService } from '../typesense/typesense.service';

// Used by container healthchecks, so it needs no token and reveals only up/down.
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly typesense: TypesenseService,
  ) {}

  @Public()
  @Get()
  async check() {
    const [database, search] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(() => 'up' as const, () => 'down' as const),
      this.typesense.isHealthy().then((ok) => (ok ? 'up' : 'down') as 'up' | 'down'),
    ]);

    // Search being down degrades the app but does not make it unusable.
    if (database === 'down') {
      throw new ServiceUnavailableException({ status: 'error', database, search });
    }
    return { status: search === 'up' ? 'ok' : 'degraded', database, search };
  }
}
