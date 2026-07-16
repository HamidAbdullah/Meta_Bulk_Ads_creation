import {
  IMAGE_EXTENSIONS,
  MEDIA_TYPES,
  VIDEO_EXTENSIONS,
  type MediaTypeKey,
} from './constants';

const IMAGE_EXT = 'jpg|jpeg|png|webp';
const VIDEO_EXT = 'mp4|mov|webm';

/** Pure index filenames: 001.mp4, 01.jpg, 1.webp */
const STRICT_INDEX = (ext: string) => new RegExp(`^(\\d+)\\.(${ext})$`, 'i');

/**
 * Prefixed index filenames used by many creative exports:
 * - 1080x1080 01.mp4
 * - 1080x1920_02.jpg
 * - square-03.png
 * - horizontal 004.mp4
 */
const PREFIXED_INDEX = (ext: string) =>
  new RegExp(
    `^(?:1080\\s*[x×]\\s*1080|1080\\s*[x×]\\s*1920|1200\\s*[x×]\\s*628|square|vertical|horizontal|story|landscape)[\\s._\\-]+(\\d+)\\.(${ext})$`,
    'i',
  );

/** Trailing index after a separator: creativename 01.mp4, ad_02.jpg */
const TRAILING_INDEX = (ext: string) => new RegExp(`[\\s._\\-](\\d+)\\.(${ext})$`, 'i');

export function extensionsForMediaType(mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE): readonly string[] {
  return mediaType === MEDIA_TYPES.VIDEO ? VIDEO_EXTENSIONS : IMAGE_EXTENSIONS;
}

export function isImageFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isVideoFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isMediaFileForType(
  filename: string,
  mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
): boolean {
  return mediaType === MEDIA_TYPES.VIDEO ? isVideoFile(filename) : isImageFile(filename);
}

/**
 * Extract creative index from a filename.
 * Accepts:
 * - 001.mp4 / 01.jpg
 * - 1080x1080 01.mp4 / 1080x1920_02.mp4 / square-03.jpg
 * - any name ending with separator + digits before the extension
 */
export function parseCreativeIndex(
  filename: string,
  mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
): string | null {
  const base = filename.split(/[/\\]/).pop()?.trim() ?? '';
  if (!base) return null;

  const ext = mediaType === MEDIA_TYPES.VIDEO ? VIDEO_EXT : IMAGE_EXT;

  const strict = base.match(STRICT_INDEX(ext));
  if (strict?.[1]) return strict[1].padStart(3, '0');

  const prefixed = base.match(PREFIXED_INDEX(ext));
  if (prefixed?.[1]) return prefixed[1].padStart(3, '0');

  const trailing = base.match(TRAILING_INDEX(ext));
  if (trailing?.[1]) return trailing[1].padStart(3, '0');

  return null;
}

/** Example filenames shown in validation / UI copy. */
export function creativeIndexExamples(mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE): string {
  const ext = mediaType === MEDIA_TYPES.VIDEO ? '.mp4' : '.jpg';
  return `001${ext} or 1080x1080 01${ext}`;
}
