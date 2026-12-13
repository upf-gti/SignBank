import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const build = (dbUp: boolean, searchUp: boolean) =>
    new HealthController(
      { $queryRaw: jest.fn(() => (dbUp ? Promise.resolve([1]) : Promise.reject(new Error('down')))) } as any,
      { isHealthy: jest.fn().mockResolvedValue(searchUp) } as any,
    );

  it('reports ok when database and search are up', async () => {
    await expect(build(true, true).check()).resolves.toEqual({ status: 'ok', database: 'up', search: 'up' });
  });

  it('stays available but degraded when only search is down', async () => {
    await expect(build(true, false).check()).resolves.toEqual({ status: 'degraded', database: 'up', search: 'down' });
  });

  it('fails with 503 when the database is down', async () => {
    await expect(build(false, true).check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
