import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtGuard } from './auth/guard/jwt.guard';
import { RolesGuard } from './auth/guard/roles.guard';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { GlossesModule } from './glosses/glosses.module';
import { GlossDataModule } from './gloss-data/gloss-data.module';
import { VideosModule } from './videos/videos.module';
import { SearchModule } from './search/search.module';
import { TypesenseModule } from './typesense/typesense.module';
import { GlossRequestsModule } from './gloss-requests/gloss-requests.module';
import { SignVideosModule } from './sign-videos/sign-videos.module';
import { ExamplesModule } from './examples/examples.module';
import { TranslationsModule } from './translations/translations.module';
import { DefinitionsModule } from './definitions/definitions.module';
import { ExampleTranslationsModule } from './example-translations/example-translations.module';
import { UsersModule } from './users/users.module';
import { BulkImportModule } from './bulk-import/bulk-import.module';
import { PhonologyValuesModule } from './phonology-values/phonology-values.module';
import { HealthModule } from './health/health.module';
import { PhonologyReviewsModule } from './phonology-reviews/phonology-reviews.module';
import { EbmlModule } from './ebml/ebml.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    PhonologyValuesModule,
    PhonologyReviewsModule,
    GlossRequestsModule,
    GlossesModule,
    GlossDataModule,
    VideosModule,
    SearchModule,
    TypesenseModule,
    SignVideosModule,
    ExamplesModule,
    TranslationsModule,
    DefinitionsModule,
    ExampleTranslationsModule,
    UsersModule,
    BulkImportModule,
    HealthModule,
    EbmlModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Every route requires a valid JWT unless it is marked @Public(); roles are checked after it.
    { provide: APP_GUARD, useClass: JwtGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
