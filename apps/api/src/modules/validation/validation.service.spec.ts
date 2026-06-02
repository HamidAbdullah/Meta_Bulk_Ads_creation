import { buildValidationReport } from '@bulk-ads/shared';

describe('Creative Validation', () => {
  it('groups matching indexes as valid', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '002.jpg'],
      '1080X1920': ['001.jpg', '002.jpg'],
      '1200X628': ['001.jpg', '002.jpg'],
    });
    expect(report.valid).toBe(true);
    expect(report.totalCreatives).toBe(2);
    expect(report.validCount).toBe(2);
  });

  it('detects missing assets', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '015.jpg'],
      '1080X1920': ['001.jpg'],
      '1200X628': ['001.jpg', '122.jpg'],
    });
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.creativeIndex === '015')).toBe(true);
    expect(report.issues.some((i) => i.creativeIndex === '122')).toBe(true);
  });
});
