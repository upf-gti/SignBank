import { APP_GUARD } from '@nestjs/core';
import { MODULE_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { AppModule } from '../app.module';
import { JwtGuard } from './guard/jwt.guard';
import { RolesGuard } from './guard/roles.guard';

type Ctor = new (...args: any[]) => any;

function collectControllers(module: Ctor, seen = new Set<Ctor>()): Ctor[] {
  if (seen.has(module)) return [];
  seen.add(module);
  const controllers: Ctor[] = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) ?? [];
  const imports: Ctor[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) ?? [];
  return [...controllers, ...imports.filter((m) => typeof m === 'function').flatMap((m) => collectControllers(m, seen))];
}

function publicRoutes(): string[] {
  return collectControllers(AppModule).flatMap((controller) => {
    const classPublic = Reflect.getMetadata('isPublic', controller) === true;
    return Object.getOwnPropertyNames(controller.prototype)
      .filter((name) => name !== 'constructor')
      .filter((name) => classPublic || Reflect.getMetadata('isPublic', controller.prototype[name]) === true)
      .map((name) => `${controller.name}.${name}`);
  });
}

describe('route access', () => {
  it('applies the JWT and role guards to every route', () => {
    const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AppModule);
    const guards = providers.filter((p: any) => p.provide === APP_GUARD).map((p: any) => p.useClass);
    expect(guards).toEqual([JwtGuard, RolesGuard]);
  });

  it('only exposes login, token refresh, logout and the cookie-checked media routes without a token', () => {
    expect(publicRoutes().sort()).toEqual([
      'AuthController.checkMediaAccess',
      'AuthController.login',
      'AuthController.logout',
      'AuthController.refreshTokens',
      'HealthController.check',
      'VideosController.streamDriveVideo',
    ]);
  });

  // A body typed inline (e.g. { gloss: string }) reaches the service unvalidated and unwhitelisted.
  it('validates every whole request body with a DTO class', () => {
    const untyped = collectControllers(AppModule).flatMap((controller) =>
      Object.getOwnPropertyNames(controller.prototype)
        .filter((name) => name !== 'constructor')
        .flatMap((name) => {
          const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, name) ?? {};
          const types: unknown[] = Reflect.getMetadata('design:paramtypes', controller.prototype, name) ?? [];
          return Object.entries(args)
            .filter(([key, arg]: [string, any]) => key.startsWith(`${RouteParamtypes.BODY}:`) && arg.data === undefined)
            .filter(([, arg]: [string, any]) => [Object, undefined].includes(types[arg.index] as any))
            .map(() => `${controller.name}.${name}`);
        }),
    );
    expect(untyped).toEqual([]);
  });
});
