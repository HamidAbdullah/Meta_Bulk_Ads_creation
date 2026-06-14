export type AiInsightImpact = 'high' | 'medium' | 'warning' | 'info';

export interface AiInsightItem {
  id: string;
  impact: AiInsightImpact;
  title: string;
  body: string;
  action?: string;
  metric?: string;
}

export interface AiAnalysisContext {
  accountName: string;
  datePreset: string;
  summary: Record<string, number>;
  campaigns: Array<Record<string, number | string>>;
  pageInsights?: Record<string, number> | null;
}

export interface AiProvider {
  readonly name: string;
  generateInsights(context: AiAnalysisContext): Promise<AiInsightItem[]>;
}
