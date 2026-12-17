/**
 * Requirement 3.28: the local UI server accepts only its own Host and same-origin (or absent)
 * Origin headers. Blocks DNS-rebinding (foreign Host) and cross-site calls (foreign Origin).
 */
export function isAllowedUiRequest(
  headers: { host?: string | undefined; origin?: string | undefined },
  port: number,
): boolean {
  const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (headers.host === undefined || !allowedHosts.includes(headers.host.toLowerCase()))
    return false;
  if (headers.origin === undefined) return true;
  return allowedHosts.some((h) => headers.origin === `http://${h}`);
}
