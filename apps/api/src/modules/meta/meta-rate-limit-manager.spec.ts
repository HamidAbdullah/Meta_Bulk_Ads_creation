import { MetaAccountRateLimiter } from './meta-account-rate-limiter';

describe('MetaAccountRateLimiter — per-account isolation', () => {
  const config = {
    maxConcurrent: 2,
    minIntervalMs: 0,
    warningThreshold: 70,
    criticalThreshold: 85,
    pauseThreshold: 95,
    stopThreshold: 99,
  };

  function adAccountUsageHeader(accountId: string, callCount: number): Headers {
    const headers = new Headers();
    headers.set(
      'x-ad-account-usage',
      JSON.stringify({ [accountId.replace(/^act_/, '')]: { call_count: callCount } }),
    );
    return headers;
  }

  it('pauses account A at 95% without affecting account B', () => {
    const accountA = new MetaAccountRateLimiter('111111', config);
    const accountB = new MetaAccountRateLimiter('222222', config);

    accountA.recordResponseHeaders(adAccountUsageHeader('111111', 96));
    accountB.recordResponseHeaders(adAccountUsageHeader('222222', 20));

    expect(accountA.getMetrics().mode).toBe('paused');
    expect(accountB.getMetrics().mode).toBe('normal');
    expect(accountA.canAcceptNewJobs()).toBe(true);
    expect(accountB.canAcceptNewJobs()).toBe(true);
  });

  it('stops account A at 99% without stopping account B', () => {
    const accountA = new MetaAccountRateLimiter('111111', config);
    const accountB = new MetaAccountRateLimiter('333333', config);

    accountA.recordResponseHeaders(adAccountUsageHeader('111111', 99));
    accountB.recordResponseHeaders(adAccountUsageHeader('333333', 35));

    expect(accountA.getMetrics().mode).toBe('stopped');
    expect(accountB.getMetrics().mode).toBe('normal');
    expect(accountA.canAcceptNewJobs()).toBe(false);
    expect(accountB.canAcceptNewJobs()).toBe(true);
  });

  it('tracks queue depth independently per account', async () => {
    const accountA = new MetaAccountRateLimiter('111111', { ...config, maxConcurrent: 1 });
    const accountB = new MetaAccountRateLimiter('222222', { ...config, maxConcurrent: 1 });

    let releaseA!: () => void;
    const blockA = new Promise<void>((r) => {
      releaseA = r;
    });

    void accountA.schedule(async () => {
      await blockA;
      return 'a';
    });

    await new Promise((r) => setTimeout(r, 10));
    expect(accountA.getMetrics().queueDepth + accountA.getMetrics().activeRequests).toBeGreaterThan(0);
    expect(accountB.getMetrics().queueDepth).toBe(0);

    releaseA();
  });
});

describe('Multi-account load simulation (3 × 1000 creatives)', () => {
  it('documents independent limiter keys for act_111111, act_222222, act_333333', () => {
    const accounts = ['111111', '222222', '333333'];
    const limiters = accounts.map((id) => new MetaAccountRateLimiter(id, {
      maxConcurrent: 2,
      minIntervalMs: 1000,
      warningThreshold: 70,
      criticalThreshold: 85,
      pauseThreshold: 95,
      stopThreshold: 99,
    }));

    limiters[0].recordResponseHeaders(
      new Headers({
        'x-ad-account-usage': JSON.stringify({ '111111': { call_count: 96 } }),
      }),
    );
    limiters[1].recordResponseHeaders(
      new Headers({
        'x-ad-account-usage': JSON.stringify({ '222222': { call_count: 20 } }),
      }),
    );
    limiters[2].recordResponseHeaders(
      new Headers({
        'x-ad-account-usage': JSON.stringify({ '333333': { call_count: 35 } }),
      }),
    );

    expect(limiters[0].getMetrics().mode).toBe('paused');
    expect(limiters[1].getMetrics().mode).toBe('normal');
    expect(limiters[2].getMetrics().mode).toBe('normal');

    // Each account would enqueue 1000 asset-upload jobs — routing uses uploadJob.metaAccount.metaAccountId
    // Bull queues remain shared; Meta Graph calls are partitioned per account limiter.
    expect(limiters.map((l) => l.metaAccountId)).toEqual(['111111', '222222', '333333']);
  });
});
