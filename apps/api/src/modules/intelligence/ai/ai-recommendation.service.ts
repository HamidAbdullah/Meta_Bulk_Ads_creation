import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiAnalysisContext, AiInsightItem, AiProvider } from './ai-provider.interface';
import { HeuristicAiProvider } from './heuristic-ai.provider';
import { GeminiAiProvider } from './gemini-ai.provider';

export type AiProviderName = 'heuristic' | 'gemini' | 'openai' | 'claude' | 'deepseek';

@Injectable()
export class AiRecommendationService {
  constructor(
    private config: ConfigService,
    private heuristic: HeuristicAiProvider,
    private gemini: GeminiAiProvider,
  ) {}

  getActiveProviderName(): AiProviderName {
    const forced = this.config.get<string>('AI_PROVIDER')?.trim()?.toLowerCase();
    if (forced === 'gemini' && this.config.get('GOOGLE_AI_API_KEY')) return 'gemini';
    if (forced === 'heuristic') return 'heuristic';
    if (this.config.get('GOOGLE_AI_API_KEY')) return 'gemini';
    return 'heuristic';
  }

  private resolveProvider(): AiProvider {
    const name = this.getActiveProviderName();
    if (name === 'gemini') return this.gemini;
    return this.heuristic;
  }

  async generateInsights(context: AiAnalysisContext): Promise<{
    provider: AiProviderName;
    items: AiInsightItem[];
  }> {
    const provider = this.resolveProvider();
    const items = await provider.generateInsights(context);
    return { provider: provider.name as AiProviderName, items };
  }
}
