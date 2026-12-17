import { RISKY_PATH_WORDS } from './constants.ts';

/** Requirement 3.21: drop query string and fragment before a URL reaches logs or reports. */
export function stripUrl(raw: string): string {
  const cut = raw.search(/[?#]/);
  return cut === -1 ? raw : raw.slice(0, cut);
}

export function pathOf(raw: string): string | null {
  try {
    return new URL(raw).pathname;
  } catch {
    return null;
  }
}

/**
 * Requirement 3.19: error text from the browser may echo URLs, form values or secrets.
 * Keep the first line, strip URL queries, and replace every known secret.
 */
export function sanitizeMessage(message: string, secrets: readonly string[]): string {
  let text = message.split('\n', 1)[0] ?? '';
  for (const secret of secrets) {
    if (secret.length > 0) text = text.split(secret).join('[REDACTED]');
  }
  return text.replace(/(https?:\/\/[^\s"'?#]+)[?#][^\s"']*/g, '$1');
}

/** Requirement 3.18. Matches whole path segments, ignoring dashes/underscores around the word. */
export function isRiskyPath(path: string): boolean {
  return path
    .toLowerCase()
    .split('/')
    .some((segment) =>
      segment.split(/[-_.]/).some((part) => (RISKY_PATH_WORDS as readonly string[]).includes(part)),
    );
}
