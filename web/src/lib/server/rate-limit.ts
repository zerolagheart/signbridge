import "server-only";

/**
 * Best-effort fixed-window limiter per client IP. On serverless platforms each
 * instance keeps its own window, so treat this as abuse damping, not a quota.
 */
const windows = new Map<string, { start: number; count: number }>();

export function rateLimited(req: Request, bucket: string, limit = 60, windowMs = 60_000): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, count: 1 });
    if (windows.size > 5000) windows.clear();
    return false;
  }
  w.count += 1;
  return w.count > limit;
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
