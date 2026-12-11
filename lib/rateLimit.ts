const store: { [key: string]: { count: number; resetTime: number } } = {};

export function rateLimit(identifier: string, limit: number = 10, windowMs: number = 60000) {
  const now = Date.now();
  const record = store[identifier];

  if (!record || now > record.resetTime) {
    store[identifier] = {
      count: 1,
      resetTime: now + windowMs,
    };
    return { success: true, limit, remaining: limit - 1 };
  }

  if (record.count >= limit) {
    return { success: false, limit, remaining: 0 };
  }

  record.count++;
  return { success: true, limit, remaining: limit - record.count };
}

/** Best-effort client IP. On Vercel the edge sets x-forwarded-for. */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for") || "";
  const first = xff.split(",")[0].trim();
  return first || (req.headers.get("x-real-ip") || "").trim() || "unknown";
}
