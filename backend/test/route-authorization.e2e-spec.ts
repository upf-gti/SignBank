import { INestApplication, RequestMethod } from '@nestjs/common';
import { MODULE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ROLES_KEY } from '../src/auth/decorator/roles.decorator';

type Ctor = new (...args: any[]) => any;
interface Route {
  name: string;
  method: string;
  path: string;
  isPublic: boolean;
  roles?: Role[];
}

// Routes that must answer without a token (they check credentials or cookies themselves).
const PUBLIC_ROUTES = new Set([
  'AuthController.login',
  'AuthController.refreshTokens',
  'AuthController.logout',
  'AuthController.checkMediaAccess',
  'HealthController.check',
  'VideosController.streamDriveVideo',
]);

const SAMPLE_ID = '00000000-0000-4000-8000-000000000000';

function collectControllers(module: Ctor, seen = new Set<Ctor>()): Ctor[] {
  if (seen.has(module)) return [];
  seen.add(module);
  const controllers: Ctor[] = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) ?? [];
  const imports: Ctor[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) ?? [];
  return [...controllers, ...imports.filter((m) => typeof m === 'function').flatMap((m) => collectControllers(m, seen))];
}

function collectRoutes(): Route[] {
  return collectControllers(AppModule).flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
    const classRoles: Role[] | undefined = Reflect.getMetadata(ROLES_KEY, controller);
    return Object.getOwnPropertyNames(controller.prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => controller.prototype[name])
      .filter((handler) => Reflect.hasMetadata(PATH_METADATA, handler))
      .map((handler) => {
        const sub = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number].toLowerCase();
        const roles: Role[] | undefined = Reflect.getMetadata(ROLES_KEY, handler) ?? classRoles;
        const path = `/${[base, sub].filter(Boolean).join('/')}`
          .replace(/\/+/g, '/')
          .replace(/:(\w+)\(\*\)/g, `gloss-videos/${SAMPLE_ID}.mp4`)
          .replace(/:(\w+)/g, SAMPLE_ID);
        return {
          name: `${controller.name}.${handler.name}`,
          method,
          path,
          isPublic: Reflect.getMetadata('isPublic', handler) === true,
          roles,
        };
      });
  });
}

describe('route authorization (e2e)', () => {
  let app: INestApplication;
  let userToken: string;
  let editorToken: string;
  const routes = collectRoutes();

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'e2e-secret-0123456789abcdef0123456789';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();

    const prisma = app.get(PrismaService);
    const user = await prisma.user.upsert({
      where: { email: 'e2e-user@example.com' },
      update: { active: true, role: Role.USER },
      create: { email: 'e2e-user@example.com', username: 'e2e-user', name: 'E2E', lastName: 'User', password: 'x', role: Role.USER },
    });
    userToken = app.get(JwtService).sign({ sub: user.id, email: user.email, role: user.role, ver: user.tokenVersion });

    const editor = await prisma.user.upsert({
      where: { email: 'e2e-editor@example.com' },
      update: { active: true, role: Role.EDITOR },
      create: { email: 'e2e-editor@example.com', username: 'e2e-editor', name: 'E2E', lastName: 'Editor', password: 'x', role: Role.EDITOR },
    });
    editorToken = app.get(JwtService).sign({ sub: editor.id, email: editor.email, role: editor.role, ver: editor.tokenVersion });
  });

  async function routesNotForbidden(token: string, restricted: Route[]): Promise<string[]> {
    const allowed: string[] = [];
    for (const route of restricted) {
      const res = await (request(app.getHttpServer()) as any)[route.method](route.path).set('Authorization', `Bearer ${token}`);
      if (res.status !== 403) allowed.push(`${route.method.toUpperCase()} ${route.path} -> ${res.status}`);
    }
    return allowed;
  }

  afterAll(async () => {
    await app?.close();
  });

  it('finds the application routes', () => {
    expect(routes.length).toBeGreaterThan(50);
  });

  it('only the reviewed routes are public', () => {
    expect(routes.filter((route) => route.isPublic).map((route) => route.name).sort()).toEqual([...PUBLIC_ROUTES].sort());
  });

  it('rejects every other route without a token', async () => {
    const open: string[] = [];
    for (const route of routes.filter((r) => !r.isPublic)) {
      const res = await (request(app.getHttpServer()) as any)[route.method](route.path);
      if (res.status !== 401) open.push(`${route.method.toUpperCase()} ${route.path} -> ${res.status}`);
    }
    expect(open).toEqual([]);
  });

  it('rejects role-restricted routes for a regular user', async () => {
    expect(await routesNotForbidden(userToken, routes.filter((r) => r.roles && !r.roles.includes(Role.USER)))).toEqual([]);
  });

  it('rejects routes not open to editors for an editor', async () => {
    expect(await routesNotForbidden(editorToken, routes.filter((r) => r.roles && !r.roles.includes(Role.EDITOR)))).toEqual([]);
  });
});
