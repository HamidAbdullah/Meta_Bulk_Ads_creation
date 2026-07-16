import { formatUploadLimitError, formatPerFileSizeError } from './upload-errors';

describe('upload limit errors', () => {
  it('maps Multipart File too large for videos', () => {
    expect(formatUploadLimitError('File too large', { mediaType: 'VIDEO' })).toBe(
      'Video exceeds maximum size (2 GB).',
    );
  });

  it('maps 413 payload too large', () => {
    expect(formatUploadLimitError('Payload Too Large', { status: 413 })).toContain(
      'Upload exceeds server limit',
    );
  });

  it('formats per-file image errors', () => {
    expect(formatPerFileSizeError('square/001.jpg', 'IMAGE')).toBe(
      'Image exceeds maximum size (100 MB): square/001.jpg',
    );
  });
});
