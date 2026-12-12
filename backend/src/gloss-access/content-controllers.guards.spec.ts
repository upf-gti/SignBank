import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtGuard } from '../auth/guard/jwt.guard';
import { RolesGuard } from '../auth/guard/roles.guard';
import { DefinitionsController } from '../definitions/definitions.controller';
import { ExamplesController } from '../examples/examples.controller';
import { ExampleTranslationsController } from '../example-translations/example-translations.controller';
import { TranslationsController } from '../translations/translations.controller';
import { SignVideosController } from '../sign-videos/sign-videos.controller';

describe('gloss content controllers', () => {
  it.each([
    DefinitionsController,
    ExamplesController,
    ExampleTranslationsController,
    TranslationsController,
    SignVideosController,
  ])('%p requires a valid JWT', (controller) => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];
    expect(guards).toEqual(expect.arrayContaining([JwtGuard, RolesGuard]));
  });
});
