export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isValidUrl(input: string): boolean {
  try {
    const url = normalizeUrl(input);
    if (!url) return false;
    new URL(url);
    return true;
  } catch {
    return false;
  }
}
