import { buildValidationReport, collectFolderFilesFromPaths, hasReadableImageHeader } from '@bulk-ads/shared';

describe('Creative Validation', () => {
  it('accepts Casuals/1080x1080 lowercase paths', () => {
    const { folderFiles } = collectFolderFilesFromPaths([
      'Casuals/1080x1080/001.jpg',
      'Casuals/1080x1920/001.jpg',
      'Casuals/1200x628/001.jpg',
    ]);
    const report = buildValidationReport(folderFiles);
    expect(report.totalCreatives).toBe(1);
    expect(report.valid).toBe(true);
  });

  it('groups matching indexes as valid regardless of image dimensions', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '002.jpg'],
      '1080X1920': ['001.jpg', '002.jpg'],
      '1200X628': ['001.jpg', '002.jpg'],
    });
    expect(report.valid).toBe(true);
    expect(report.totalCreatives).toBe(2);
    expect(report.validCount).toBe(2);
    expect(report.issues.some((i) => i.message.includes('dimensions'))).toBe(false);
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

  it('flags invalid filenames', () => {
    const report = buildValidationReport({
      '1080X1080': ['photo.jpg'],
      '1080X1920': ['001.jpg'],
      '1200X628': ['001.jpg'],
    });
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.code === 'INVALID_FILENAME')).toBe(true);
  });

  it('flags unreadable files without checking dimensions', () => {
    const report = buildValidationReport(
      {
        '1080X1080': ['001.jpg'],
        '1080X1920': ['001.jpg'],
        '1200X628': ['001.jpg'],
      },
      [{ index: '001', folder: '1080X1080', filename: '001.jpg' }],
    );
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.code === 'UNREADABLE_FILE')).toBe(true);
    expect(report.issues.some((i) => i.message.includes('dimensions'))).toBe(false);
  });

  it('accepts valid JPEG headers', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    expect(hasReadableImageHeader(jpeg)).toBe(true);
  });

  it('rejects empty buffers', () => {
    expect(hasReadableImageHeader(Buffer.alloc(0))).toBe(false);
    expect(hasReadableImageHeader(null)).toBe(false);
  });
});
