import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TypesenseModule } from '../typesense/typesense.module';
import { PhonologyReviewsModule } from '../phonology-reviews/phonology-reviews.module';
import { BulkImportController } from './bulk-import.controller';
import { BulkImportService } from './bulk-import.service';

@Module({
  imports: [PrismaModule, TypesenseModule, PhonologyReviewsModule],
  controllers: [BulkImportController],
  providers: [BulkImportService],
})
export class BulkImportModule {}
