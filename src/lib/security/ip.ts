/**
 * Client IP derivation.
 *
 * `X-Forwarded-For` is a chain: `client, proxy1, proxy2`. Entries to the LEFT can be
 * forged by the caller, while the RIGHT-most entry is the one appended by the nearest
 * trusted proxy (Vercel, nginx, ALB). Taking the right-most value prevents an attacker
 * from rotating a fake header to bypass rate limiting.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length) return parts[parts.length - 1].slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);
  return "unknown";
}

export function userAgentOf(request: Request): string {
  return (request.headers.get("user-agent") ?? "unknown").slice(0, 500);
}
