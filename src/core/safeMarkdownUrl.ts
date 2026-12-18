/**
 * Strict URL sanitizer for Markdown links rendered in chat UI.
 * Permits only http:, https:, and mailto: schemes; blocks javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeMarkdownUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim().replace(/[\u0000-\u001F\u007F]/g, '');
  if (!trimmed) return '';
  // Allow safe relative anchors only
  if (trimmed.startsWith('#')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}
