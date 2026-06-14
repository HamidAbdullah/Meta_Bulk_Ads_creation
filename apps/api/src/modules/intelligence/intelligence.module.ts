import { Module } from '@nestjs/common';
import { MetricsModule } from '../metrics/metrics.module';
import { AiRecommendationService } from './ai/ai-recommendation.service';
import { HeuristicAiProvider } from './ai/heuristic-ai.provider';
import { GeminiAiProvider } from './ai/gemini-ai.provider';
import { IntelligenceController } from './intelligence.controller';
import { IntelligenceService } from './intelligence.service';

@Module({
  imports: [MetricsModule],
  controllers: [IntelligenceController],
  providers: [
    IntelligenceService,
    AiRecommendationService,
    HeuristicAiProvider,
    GeminiAiProvider,
  ],
  exports: [IntelligenceService, AiRecommendationService],
})
export class IntelligenceModule {}
