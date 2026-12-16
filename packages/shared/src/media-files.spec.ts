import { parseCreativeIndex } from './media-files';

describe('parseCreativeIndex', () => {
  it('accepts strict indexes', () => {
    expect(parseCreativeIndex('001.mp4', 'VIDEO')).toBe('001');
    expect(parseCreativeIndex('01.jpg', 'IMAGE')).toBe('001');
    expect(parseCreativeIndex('4.webp', 'IMAGE')).toBe('004');
  });

  it('accepts size-prefixed export names like 1080x1080 01.mp4', () => {
    expect(parseCreativeIndex('1080x1080 01.mp4', 'VIDEO')).toBe('001');
    expect(parseCreativeIndex('1080x1080 02.mp4', 'VIDEO')).toBe('002');
    expect(parseCreativeIndex('1080x1920 03.mp4', 'VIDEO')).toBe('003');
    expect(parseCreativeIndex('1200x628 04.mp4', 'VIDEO')).toBe('004');
    expect(parseCreativeIndex('1080X1080_01.jpg', 'IMAGE')).toBe('001');
    expect(parseCreativeIndex('1080x1920-12.png', 'IMAGE')).toBe('012');
  });

  it('accepts placement-name prefixes', () => {
    expect(parseCreativeIndex('square 01.mp4', 'VIDEO')).toBe('001');
    expect(parseCreativeIndex('vertical_02.mp4', 'VIDEO')).toBe('002');
    expect(parseCreativeIndex('horizontal-3.jpg', 'IMAGE')).toBe('003');
  });

  it('rejects names without a clear index', () => {
    expect(parseCreativeIndex('photo.jpg', 'IMAGE')).toBeNull();
    expect(parseCreativeIndex('1080x1080.mp4', 'VIDEO')).toBeNull();
    expect(parseCreativeIndex('readme.txt', 'VIDEO')).toBeNull();
  });
});
