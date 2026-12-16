import { buildValidationReport, collectFolderFilesFromPaths, hasReadableImageHeader } from '@bulk-ads/shared';
import { resolvePlacementAsset, PLACEMENT_FALLBACK_PRIORITY } from '@bulk-ads/shared';
import { CREATIVE_FOLDERS } from '@bulk-ads/shared';

describe('Creative Validation with placement fallbacks', () => {
  it('accepts Casuals/1080x1080 lowercase paths', () => {
    const { folderFiles } = collectFolderFilesFromPaths([
      'Casuals/1080x1080/001.jpg',
      'Casuals/1080x1920/001.jpg',
      'Casuals/1200x628/001.jpg',
    ]);
    const report = buildValidationReport(folderFiles);
    expect(report.totalCreatives).toBe(1);
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID');
  });

  it('accepts square / vertical / horizontal folder names', () => {
    const { folderFiles } = collectFolderFilesFromPaths([
      'Casuals/square/001.jpg',
      'Casuals/vertical/001.jpg',
      'Casuals/horizontal/001.jpg',
    ]);
    const report = buildValidationReport(folderFiles);
    expect(report.totalCreatives).toBe(1);
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID');
    expect(report.folderSummary).toEqual({
      square: 1,
      vertical: 1,
      horizontal: 1,
      creativesToGenerate: 1,
    });
  });

  it('validates video files with the same folder structure', () => {
    const { folderFiles } = collectFolderFilesFromPaths(
      ['Campaign/square/001.mp4', 'Campaign/vertical/001.mp4'],
      { mediaType: 'VIDEO' },
    );
    const report = buildValidationReport(folderFiles, [], undefined, { mediaType: 'VIDEO' });
    expect(report.totalCreatives).toBe(1);
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID_WITH_WARNINGS');
    expect(report.folderSummary.horizontal).toBe(0);
  });

  it('accepts size-prefixed video filenames like 1080x1080 01.mp4', () => {
    const { folderFiles } = collectFolderFilesFromPaths(
      [
        'VIDEO PRE-Book Now/1080x1080/1080x1080 01.mp4',
        'VIDEO PRE-Book Now/1080x1080/1080x1080 02.mp4',
        'VIDEO PRE-Book Now/1080x1920/1080x1920 01.mp4',
        'VIDEO PRE-Book Now/1080x1920/1080x1920 02.mp4',
      ],
      { mediaType: 'VIDEO' },
    );
    const report = buildValidationReport(folderFiles, [], undefined, { mediaType: 'VIDEO' });
    expect(report.issues.filter((i) => i.code === 'INVALID_FILENAME')).toHaveLength(0);
    expect(report.totalCreatives).toBe(2);
    expect(report.valid).toBe(true);
    expect(report.folderSummary.square).toBe(2);
    expect(report.folderSummary.vertical).toBe(2);
  });

  it('groups matching indexes as valid regardless of image dimensions', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '002.jpg'],
      '1080X1920': ['001.jpg', '002.jpg'],
      '1200X628': ['001.jpg', '002.jpg'],
    });
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID');
    expect(report.totalCreatives).toBe(2);
    expect(report.validCount).toBe(2);
    expect(report.issues.some((i) => i.message.includes('dimensions'))).toBe(false);
  });

  it('accepts missing placement folders with fallbacks and warnings', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '015.jpg'],
      '1080X1920': ['001.jpg'],
      '1200X628': [],
    });
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID_WITH_WARNINGS');
    expect(report.totalCreatives).toBe(2);
    expect(report.validCount).toBe(2);
    expect(report.warnings.some((w) => w.code === 'MISSING_FOLDER')).toBe(true);
    expect(report.folderSummary.horizontal).toBe(0);
    expect(report.folderSummary.creativesToGenerate).toBe(2);

    const c015 = report.creatives.find((c) => c.index === '015')!;
    expect(c015.valid).toBe(true);
    expect(c015.assets['1080X1080']?.isFallback).toBe(false);
    expect(c015.assets['1080X1920']?.sourceFolder).toBe('1080X1080');
    expect(c015.assets['1200X628']?.sourceFolder).toBe('1080X1080');
  });

  it('uses max image count across folders as creative total (union of indexes)', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '002.jpg', '003.jpg', '004.jpg'],
      '1080X1920': ['001.jpg', '002.jpg'],
      '1200X628': ['001.jpg', '002.jpg', '003.jpg'],
    });
    expect(report.totalCreatives).toBe(4);
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID_WITH_WARNINGS');

    const c4 = report.creatives.find((c) => c.index === '004')!;
    expect(c4.assets['1080X1080']?.sourceFolder).toBe('1080X1080');
    expect(c4.assets['1080X1920']?.sourceFolder).toBe('1080X1080');
    expect(c4.assets['1200X628']?.sourceFolder).toBe('1080X1080');
  });

  it('accepts square-only uploads', () => {
    const report = buildValidationReport({
      '1080X1080': ['001.jpg', '002.jpg'],
      '1080X1920': [],
      '1200X628': [],
    });
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID_WITH_WARNINGS');
    expect(report.totalCreatives).toBe(2);
    expect(report.placementMapping.every((m) => m.sourceFolder === '1080X1080')).toBe(true);
  });

  it('accepts vertical-only uploads', () => {
    const report = buildValidationReport({
      '1080X1080': [],
      '1080X1920': ['001.jpg'],
      '1200X628': [],
    });
    expect(report.valid).toBe(true);
    expect(report.creatives[0]!.assets['1080X1080']?.sourceFolder).toBe('1080X1920');
    expect(report.creatives[0]!.assets['1200X628']?.sourceFolder).toBe('1080X1920');
  });

  it('accepts horizontal-only uploads', () => {
    const report = buildValidationReport({
      '1080X1080': [],
      '1080X1920': [],
      '1200X628': ['001.jpg'],
    });
    expect(report.valid).toBe(true);
    expect(report.creatives[0]!.assets['1080X1080']?.sourceFolder).toBe('1200X628');
    expect(report.creatives[0]!.assets['1080X1920']?.sourceFolder).toBe('1200X628');
  });

  it('flags invalid filenames as errors but keeps other creatives launchable', () => {
    const report = buildValidationReport({
      '1080X1080': ['photo.jpg', '001.jpg'],
      '1080X1920': [],
      '1200X628': [],
    });
    expect(report.issues.some((i) => i.code === 'INVALID_FILENAME')).toBe(true);
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID_WITH_WARNINGS');
    expect(report.totalCreatives).toBe(1);
  });

  it('fails only when no valid images exist', () => {
    const report = buildValidationReport({
      '1080X1080': ['photo.jpg'],
      '1080X1920': [],
      '1200X628': [],
    });
    expect(report.valid).toBe(false);
    expect(report.status).toBe('INVALID');
    expect(report.issues.some((i) => i.code === 'NO_VALID_IMAGES' || i.code === 'INVALID_FILENAME')).toBe(
      true,
    );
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
    // Still launchable — story/landscape cover all placements via fallback
    expect(report.valid).toBe(true);
    expect(report.status).toBe('VALID_WITH_WARNINGS');
    expect(report.issues.some((i) => i.code === 'UNREADABLE_FILE')).toBe(true);
    expect(report.creatives[0]!.assets['1080X1080']?.sourceFolder).toBe('1080X1920');
  });

  it('fails when the only image is unreadable', () => {
    const report = buildValidationReport(
      {
        '1080X1080': ['001.jpg'],
        '1080X1920': [],
        '1200X628': [],
      },
      [{ index: '001', folder: '1080X1080', filename: '001.jpg' }],
    );
    expect(report.valid).toBe(false);
    expect(report.status).toBe('INVALID');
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

describe('Placement fallback priority', () => {
  it('follows Square → Vertical → Horizontal for square placement', () => {
    expect([...PLACEMENT_FALLBACK_PRIORITY[CREATIVE_FOLDERS.SQUARE]]).toEqual([
      CREATIVE_FOLDERS.SQUARE,
      CREATIVE_FOLDERS.STORY,
      CREATIVE_FOLDERS.LANDSCAPE,
    ]);
  });

  it('resolves horizontal from square when landscape missing', () => {
    const result = resolvePlacementAsset(CREATIVE_FOLDERS.LANDSCAPE, {
      [CREATIVE_FOLDERS.SQUARE]: {
        folder: CREATIVE_FOLDERS.SQUARE,
        filename: '001.jpg',
        path: '1080X1080/001.jpg',
      },
      [CREATIVE_FOLDERS.STORY]: {
        folder: CREATIVE_FOLDERS.STORY,
        filename: '001.jpg',
        path: '1080X1920/001.jpg',
      },
    });
    expect(result?.source.folder).toBe(CREATIVE_FOLDERS.SQUARE);
    expect(result?.isFallback).toBe(true);
  });

  it('resolves vertical from square when story missing', () => {
    const result = resolvePlacementAsset(CREATIVE_FOLDERS.STORY, {
      [CREATIVE_FOLDERS.SQUARE]: {
        folder: CREATIVE_FOLDERS.SQUARE,
        filename: '002.jpg',
        path: '1080X1080/002.jpg',
      },
      [CREATIVE_FOLDERS.LANDSCAPE]: {
        folder: CREATIVE_FOLDERS.LANDSCAPE,
        filename: '002.jpg',
        path: '1200X628/002.jpg',
      },
    });
    expect(result?.source.folder).toBe(CREATIVE_FOLDERS.SQUARE);
    expect(result?.isFallback).toBe(true);
  });
});
