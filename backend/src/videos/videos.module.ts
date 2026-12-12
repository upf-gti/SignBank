import { Module } from '@nestjs/common';
import { VideosController } from './videos.controller';
import { VideosService } from './videos.service';
import { GlossAccessModule } from '../gloss-access/gloss-access.module';

@Module({
  imports: [GlossAccessModule],
  controllers: [VideosController],
  providers: [VideosService],
  exports: [VideosService]
})
export class VideosModule {} 