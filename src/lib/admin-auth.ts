import { timingSafeEqual } from "node:crypto";

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isAdminRequest(request: Request): boolean {
  const username = process.env.ADMIN_BASIC_USERNAME;
  const password = process.env.ADMIN_BASIC_PASSWORD;
  if (!username || !password) return false;
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Basic ")) return false;
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const separator = decoded.indexOf(":");
    return separator > 0 && safeEqual(decoded.slice(0, separator), username) && safeEqual(decoded.slice(separator + 1), password);
  } catch {
    return false;
  }
}

export function unauthorizedAdminResponse(): Response {
  return new Response("Administrator authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Best Boli Admin", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}
