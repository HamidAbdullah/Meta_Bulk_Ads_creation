# Testing Strategy

## Unit Tests

- **Shared package**: creative grouping, validation report generation
- **API services**: auth, validation folder/index checks (mocked sharp for readability)
- **Utils**: exponential retry, rate limit detection

Location: `apps/api/src/**/*.spec.ts`, `packages/shared/src/**/*.spec.ts`

```bash
pnpm --filter @bulk-ads/api test
```

## Integration Tests

- Auth flow (register → login → refresh)
- Job CRUD with test database
- Validation endpoint with fixture folder structure

Use Testcontainers for PostgreSQL + Redis in CI.

## E2E Tests

- Playwright: login → wizard → validate (mock Meta)
- API e2e: `apps/api/test/jest-e2e.json`

## Load Tests

- k6 or Artillery simulating 1k/5k/10k queue jobs
- Verify worker HPA scales and Meta rate limiter holds

## Manual QA Checklist

- [ ] Folder with 3 aspect ratios and matching indexes
- [ ] Missing asset shows in validation report
- [ ] Invalid filenames flagged
- [ ] Unreadable files flagged
- [ ] Launch blocked when validation fails
- [ ] WebSocket progress updates in real time
- [ ] Retry failed creatives
- [ ] Draft vs Publish status
