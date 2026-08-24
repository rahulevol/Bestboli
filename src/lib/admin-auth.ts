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

export function getAdminIdentity(request: Request): string {
  if (!isAdminRequest(request)) throw new Error("Administrator authorization is required.");
  const header = request.headers.get("authorization")!;
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  return decoded.slice(0, decoded.indexOf(":"));
}

/**
 * Basic authentication is ambient browser state, so authentication alone does
 * not protect a mutating endpoint from cross-site form submissions. Admin
 * writes must be JSON and, when the browser supplies request provenance, come
 * from this exact origin. Non-browser operators can still use Basic auth with
 * an explicit JSON content type.
 */
export function getAdminMutationIdentity(request: Request): string {
  const identity = getAdminIdentity(request);
  const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") throw new Error("Administrator changes require a JSON request.");

  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") throw new Error("Cross-site administrator requests are not allowed.");

  const origin = request.headers.get("origin");
  if (origin) {
    let originUrl: URL;
    try {
      originUrl = new URL(origin);
    } catch {
      throw new Error("The administrator request origin is invalid.");
    }
    // Frameworks and reverse proxies can expose an internal request URL while
    // preserving the browser-facing host in forwarding headers. Compare the
    // Origin to that effective public origin, not the internal URL alone.
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim();
    const host = forwardedHost || request.headers.get("host")?.trim() || new URL(request.url).host;
    const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim().toLowerCase();
    const protocol = forwardedProtocol || new URL(request.url).protocol.slice(0, -1);
    if (!host || !["http", "https"].includes(protocol)) {
      throw new Error("The administrator request origin is invalid.");
    }
    let effectiveOrigin: string;
    try {
      effectiveOrigin = new URL(`${protocol}://${host}`).origin;
    } catch {
      throw new Error("The administrator request origin is invalid.");
    }
    if (originUrl.origin !== effectiveOrigin) {
      throw new Error("Cross-origin administrator requests are not allowed.");
    }
  }
  return identity;
}

export function unauthorizedAdminResponse(): Response {
  return new Response("Administrator authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Best Boli Admin", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}
