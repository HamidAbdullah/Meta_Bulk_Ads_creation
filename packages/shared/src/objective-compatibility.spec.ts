import {
  isMessagingTargeting,
  validateWebsiteTrafficAdCompatibility,
} from './objective-compatibility';

describe('objective-compatibility', () => {
  it('rejects REPLIES optimization with website creative', () => {
    const result = validateWebsiteTrafficAdCompatibility(
      {
        campaignObjective: 'OUTCOME_ENGAGEMENT',
        optimizationGoal: 'REPLIES',
        destinationType: 'MESSENGER',
      },
      { cta: 'LEARN_MORE', destinationUrl: 'https://example.com' },
    );

    expect(result.compatible).toBe(false);
    expect(result.message).toContain('Messenger optimization');
  });

  it('rejects MESSAGES campaign objective with website URL', () => {
    const result = validateWebsiteTrafficAdCompatibility(
      { campaignObjective: 'MESSAGES', optimizationGoal: 'CONVERSATIONS' },
      { cta: 'SHOP_NOW', destinationUrl: 'https://shop.example.com' },
    );

    expect(result.compatible).toBe(false);
    expect(isMessagingTargeting({ campaignObjective: 'MESSAGES' })).toBe(true);
  });

  it('allows OUTCOME_TRAFFIC with LEARN_MORE website ad', () => {
    const result = validateWebsiteTrafficAdCompatibility(
      {
        campaignObjective: 'OUTCOME_TRAFFIC',
        optimizationGoal: 'LINK_CLICKS',
        destinationType: 'WEBSITE',
      },
      { cta: 'LEARN_MORE', destinationUrl: 'https://example.com' },
    );

    expect(result.compatible).toBe(true);
  });

  it('rejects lead generation with messenger destination', () => {
    const result = validateWebsiteTrafficAdCompatibility(
      {
        campaignObjective: 'LEAD_GENERATION',
        optimizationGoal: 'LEAD_GENERATION',
        destinationType: 'MESSENGER',
      },
      { cta: 'LEARN_MORE', destinationUrl: 'https://example.com' },
    );

    expect(result.compatible).toBe(false);
  });
});
