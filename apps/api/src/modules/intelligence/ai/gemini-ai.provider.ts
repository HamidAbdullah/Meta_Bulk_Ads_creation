import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiAnalysisContext, AiInsightItem, AiProvider } from './ai-provider.interface';
import { HeuristicAiProvider } from './heuristic-ai.provider';

@Injectable()
export class GeminiAiProvider implements AiProvider {
  readonly name = 'gemini';
  private readonly logger = new Logger(GeminiAiProvider.name);

  constructor(
    private config: ConfigService,
    private fallback: HeuristicAiProvider,
  ) {}

  async generateInsights(context: AiAnalysisContext): Promise<AiInsightItem[]> {
    const apiKey = this.config.get<string>('GOOGLE_AI_API_KEY')?.trim();
    if (!apiKey) {
      return this.fallback.generateInsights(context);
    }

    const model = this.config.get<string>('GOOGLE_AI_MODEL')?.trim() ?? 'gemini-2.0-flash';
    const prompt = `You are a performance marketing analyst for a Meta ads SaaS called BulkAds Studio.
Analyze this ad account data and return JSON only: an array of 3-5 insight objects.
Each object: { "impact": "high"|"medium"|"warning"|"info", "title": string, "body": string, "action": string }
Focus on: what happened, why, opportunity, next action. Be concise and actionable.

Account: ${context.accountName}
Period: ${context.datePreset}
Summary: ${JSON.stringify(context.summary)}
Top campaigns: ${JSON.stringify(context.campaigns.slice(0, 8))}
Page: ${JSON.stringify(context.pageInsights ?? null)}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        },
      );
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty Gemini response');
      const parsed = JSON.parse(text) as Array<Omit<AiInsightItem, 'id'>>;
      return parsed.map((item, i) => ({
        id: `gemini-${i}`,
        impact: item.impact ?? 'info',
        title: item.title,
        body: item.body,
        action: item.action,
        metric: item.metric,
      }));
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'Gemini failed; using heuristic');
      return this.fallback.generateInsights(context);
    }
  }
}
