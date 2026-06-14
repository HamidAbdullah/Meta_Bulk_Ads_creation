import { Injectable } from '@nestjs/common';
import type { AiAnalysisContext, AiInsightItem, AiProvider } from './ai-provider.interface';

@Injectable()
export class HeuristicAiProvider implements AiProvider {
  readonly name = 'heuristic';

  async generateInsights(context: AiAnalysisContext): Promise<AiInsightItem[]> {
    const items: AiInsightItem[] = [];
    const { summary, campaigns } = context;

    if (campaigns.length > 0) {
      const bySpend = [...campaigns].sort(
        (a, b) => Number(b.spend ?? 0) - Number(a.spend ?? 0),
      );
      const top = bySpend[0];
      const topSpend = Number(top.spend ?? 0);
      const totalSpend = summary.spend ?? 0;
      if (topSpend > 0 && totalSpend > 0) {
        const share = Math.round((topSpend / totalSpend) * 100);
        if (share >= 30) {
          items.push({
            id: 'top-campaign-concentration',
            impact: share >= 50 ? 'high' : 'medium',
            title: `${top.campaignName} drives ${share}% of spend`,
            body: `Campaign "${top.campaignName}" accounts for ${share}% of total spend in this period.`,
            action:
              share >= 50
                ? 'Consider diversifying budget or scaling this winner with a dedicated ad set.'
                : 'Review if budget shift to top performer could improve overall ROAS.',
            metric: 'spend_share',
          });
        }
      }

      const fatigued = campaigns.filter((c) => {
        const ctr = Number(c.ctr ?? 0);
        const freq = Number(c.frequency ?? 0);
        return ctr > 0 && ctr < 1.2 && freq > 2.5;
      });
      if (fatigued.length > 0) {
        const c = fatigued[0];
        items.push({
          id: 'creative-fatigue',
          impact: 'warning',
          title: `${c.campaignName} may be fatiguing`,
          body: `CTR is ${Number(c.ctr).toFixed(2)}% with frequency ${Number(c.frequency ?? 0).toFixed(1)} — engagement may be declining.`,
          action: 'Refresh creative assets or narrow audience to reduce frequency.',
          metric: 'ctr',
        });
      }

      const winners = campaigns.filter((c) => Number(c.ctr ?? 0) >= 2 && Number(c.clicks ?? 0) > 20);
      if (winners.length > 0) {
        const w = winners.sort((a, b) => Number(b.ctr) - Number(a.ctr))[0];
        items.push({
          id: 'scaling-opportunity',
          impact: 'high',
          title: `Strong CTR on ${w.campaignName}`,
          body: `CTR ${Number(w.ctr).toFixed(2)}% with ${Number(w.clicks)} clicks — performance above account average.`,
          action: 'Test increasing daily budget by 15–20% while monitoring frequency.',
          metric: 'ctr',
        });
      }
    }

    if (summary.impressions > 0 && summary.clicks > 0) {
      const ctr = summary.ctr ?? (summary.clicks / summary.impressions) * 100;
      if (ctr < 1) {
        items.push({
          id: 'low-account-ctr',
          impact: 'warning',
          title: 'Account CTR below 1%',
          body: `Overall CTR is ${ctr.toFixed(2)}%. Creative or audience targeting may need refinement.`,
          action: 'Review underperforming campaigns and test new hooks or placements.',
          metric: 'ctr',
        });
      }
    }

    if (context.pageInsights?.pageEngagedUsers && context.pageInsights.pageEngagedUsers > 500) {
      items.push({
        id: 'retargeting-pool',
        impact: 'medium',
        title: 'Retargeting opportunity on Page engagers',
        body: `${context.pageInsights.pageEngagedUsers.toLocaleString()} engaged users on your Facebook Page this period.`,
        action: 'Launch a warm audience campaign targeting Page engagers (7–14 day window).',
        metric: 'page_engaged_users',
      });
    }

    if (items.length === 0) {
      items.push({
        id: 'baseline',
        impact: 'info',
        title: 'Performance stable',
        body: `No critical issues detected for ${context.accountName} in the selected period.`,
        action: 'Continue monitoring or expand testing with new creatives.',
      });
    }

    return items.slice(0, 6);
  }
}
