import { Module } from '@nestjs/common';
import { AutoEvolutionController } from './auto-evolution.controller';
import { AutoEvolutionService } from './auto-evolution.service';

@Module({
  providers: [AutoEvolutionService],
  controllers: [AutoEvolutionController],
  exports: [AutoEvolutionService],
})
export class AutoEvolutionModule {}
