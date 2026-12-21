import { Module } from '@nestjs/common';
import { EbmlController } from './ebml.controller';
import { EbmlService } from './ebml.service';

@Module({
  controllers: [EbmlController],
  providers: [EbmlService],
})
export class EbmlModule {}
