import { Module } from '@nestjs/common';
import { KbGapsController } from './kb-gaps.controller';
import { KbGapService } from './services/kb-gap.service';
import { KbGapRepo } from './repos/kb-gap.repo';

@Module({
  controllers: [KbGapsController],
  providers: [KbGapService, KbGapRepo],
  exports: [KbGapService],
})
export class KbGapsModule {}
