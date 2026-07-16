import { MEDIA_TYPES, UPLOAD_LIMITS, type MediaTypeKey } from './constants';

/** Map Multer / Nest / proxy size failures to clear user-facing messages. */
export function formatUploadLimitError(
  rawMessage: string | undefined,
  options?: { mediaType?: MediaTypeKey; status?: number },
): string {
  const message = (rawMessage ?? '').trim();
  const lower = message.toLowerCase();
  const mediaType = options?.mediaType ?? MEDIA_TYPES.IMAGE;
  const cap =
    mediaType === MEDIA_TYPES.VIDEO ? UPLOAD_LIMITS.VIDEO.label : UPLOAD_LIMITS.IMAGE.label;
  const noun = mediaType === MEDIA_TYPES.VIDEO ? 'Video' : 'Image';

  if (
    options?.status === 413 ||
    lower.includes('payload too large') ||
    lower.includes('request entity too large') ||
    lower.includes('entity too large')
  ) {
    return 'Upload exceeds server limit. Try fewer files per request, or contact support if this persists.';
  }

  if (
    lower.includes('file too large') ||
    lower.includes('limit_file_size') ||
    lower.includes('maxfilesize')
  ) {
    return `${noun} exceeds maximum size (${cap}).`;
  }

  if (lower.includes('limit_file_count') || lower.includes('too many files')) {
    const max =
      mediaType === MEDIA_TYPES.VIDEO
        ? UPLOAD_LIMITS.VIDEO.maxFiles
        : UPLOAD_LIMITS.IMAGE.maxFiles;
    return `Too many files. Maximum is ${max.toLocaleString()} ${noun.toLowerCase()}s per upload.`;
  }

  if (lower.includes('limit_unexpected_file')) {
    return 'Unexpected upload field. Please re-select your creative folder and try again.';
  }

  return message || 'Upload failed';
}

export function formatPerFileSizeError(filename: string, mediaType: MediaTypeKey): string {
  const cap =
    mediaType === MEDIA_TYPES.VIDEO ? UPLOAD_LIMITS.VIDEO.label : UPLOAD_LIMITS.IMAGE.label;
  const noun = mediaType === MEDIA_TYPES.VIDEO ? 'Video' : 'Image';
  return `${noun} exceeds maximum size (${cap}): ${filename}`;
}
