import { CREATIVE_FOLDERS, MEDIA_TYPES } from './constants';
import {
  collectFolderFilesFromPaths,
  normalizeFolderName,
  parseUploadFilePath,
} from './paths';

describe('normalizeFolderName', () => {
  it('accepts size folders case-insensitively', () => {
    expect(normalizeFolderName('1080x1080')).toBe(CREATIVE_FOLDERS.SQUARE);
    expect(normalizeFolderName('1080X1920')).toBe(CREATIVE_FOLDERS.STORY);
    expect(normalizeFolderName('1200x628')).toBe(CREATIVE_FOLDERS.LANDSCAPE);
  });

  it('accepts square / vertical / horizontal names', () => {
    expect(normalizeFolderName('square')).toBe(CREATIVE_FOLDERS.SQUARE);
    expect(normalizeFolderName('Vertical')).toBe(CREATIVE_FOLDERS.STORY);
    expect(normalizeFolderName('HORIZONTAL')).toBe(CREATIVE_FOLDERS.LANDSCAPE);
  });

  it('accepts story / landscape aliases', () => {
    expect(normalizeFolderName('story')).toBe(CREATIVE_FOLDERS.STORY);
    expect(normalizeFolderName('landscape')).toBe(CREATIVE_FOLDERS.LANDSCAPE);
  });

  it('rejects unknown folders', () => {
    expect(normalizeFolderName('feed')).toBeNull();
    expect(normalizeFolderName('Casuals')).toBeNull();
  });
});

describe('parseUploadFilePath with folder aliases', () => {
  it('parses named placement folders for images', () => {
    expect(parseUploadFilePath('Casuals/square/001.jpg')).toEqual({
      folder: CREATIVE_FOLDERS.SQUARE,
      filename: '001.jpg',
      relativePath: 'Casuals/square/001.jpg',
    });
    expect(parseUploadFilePath('vertical/002.png')?.folder).toBe(CREATIVE_FOLDERS.STORY);
    expect(parseUploadFilePath('horizontal/003.webp')?.folder).toBe(CREATIVE_FOLDERS.LANDSCAPE);
  });

  it('parses video files under the same folder structure', () => {
    const parsed = parseUploadFilePath('Casuals/square/001.mp4', {
      mediaType: MEDIA_TYPES.VIDEO,
    });
    expect(parsed).toEqual({
      folder: CREATIVE_FOLDERS.SQUARE,
      filename: '001.mp4',
      relativePath: 'Casuals/square/001.mp4',
    });
    expect(
      parseUploadFilePath('vertical/002.mov', { mediaType: MEDIA_TYPES.VIDEO })?.folder,
    ).toBe(CREATIVE_FOLDERS.STORY);
  });

  it('ignores image files when mediaType is VIDEO', () => {
    expect(
      parseUploadFilePath('square/001.jpg', { mediaType: MEDIA_TYPES.VIDEO }),
    ).toBeNull();
  });
});

describe('collectFolderFilesFromPaths aliases', () => {
  it('maps mixed size and name folders to canonical keys', () => {
    const { folderFiles, pathMap } = collectFolderFilesFromPaths([
      'Campaign/square/001.jpg',
      'Campaign/1080x1920/001.jpg',
      'Campaign/horizontal/001.jpg',
    ]);
    expect(folderFiles[CREATIVE_FOLDERS.SQUARE]).toEqual(['001.jpg']);
    expect(folderFiles[CREATIVE_FOLDERS.STORY]).toEqual(['001.jpg']);
    expect(folderFiles[CREATIVE_FOLDERS.LANDSCAPE]).toEqual(['001.jpg']);
    expect(pathMap[`${CREATIVE_FOLDERS.SQUARE}/001.jpg`]).toBe('Campaign/square/001.jpg');
    expect(pathMap[`${CREATIVE_FOLDERS.LANDSCAPE}/001.jpg`]).toBe('Campaign/horizontal/001.jpg');
  });
});
