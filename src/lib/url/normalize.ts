import { domainToASCII } from "node:url";
import type { NormalizedDestination } from "@/types/domain";

const deniedHosts = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "cutt.ly", "shorturl.at",
  "discord.gg", "discord.com", "telegram.me", "t.me", "wa.me", "api.whatsapp.com", "m.me", "signal.group",
]);
const pathIdentityHosts = new Set(["github.com", "apps.apple.com", "play.google.com"]);
const trackingParams = /^(utm_.+|fbclid|gclid|dclid|msclkid|ref|referrer|source|campaign|affiliate|aff)$/i;

function normalizeX(value: string): NormalizedDestination | null {
  let handle: string | null = null;
  if (value.startsWith("@")) handle = value.slice(1);
  else {
    const candidate = value.match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/(@?[A-Za-z0-9_]{1,15})(?:[/?#].*)?$/i);
    if (candidate) handle = candidate[1].replace(/^@/, "");
  }
  if (!handle) return null;
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) throw new Error("Enter a valid X handle.");
  const lower = handle.toLowerCase();
  if (["home", "intent", "share", "search", "explore", "settings", "messages"].includes(lower)) {
    throw new Error("That X address is not a public profile.");
  }
  return {
    kind: "x",
    canonicalKey: `x:@${lower}`,
    destinationUrl: `https://x.com/${handle}`,
    domain: "x.com",
    suggestedName: `@${handle}`,
  };
}

export function normalizeDestination(input: string): NormalizedDestination {
  const raw = input.trim();
  if (!raw) throw new Error("Enter a website or X handle.");
  const x = normalizeX(raw);
  if (x) return x;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:/i.test(raw)) throw new Error("Only public HTTP and HTTPS websites are allowed.");

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error("Enter a valid public website.");
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error("Only public HTTP and HTTPS websites are allowed.");
  if (url.username || url.password) throw new Error("URLs containing credentials are not allowed.");

  let hostname = domainToASCII(url.hostname.toLowerCase().replace(/\.$/, ""));
  if (!hostname) throw new Error("Enter a valid public hostname.");
  if (hostname.startsWith("www.") && hostname.split(".").length > 2) hostname = hostname.slice(4);
  if (deniedHosts.has(hostname) || [...deniedHosts].some((denied) => hostname.endsWith(`.${denied}`))) {
    throw new Error("Short links and invitation links are not accepted.");
  }
  if (hostname === "localhost" || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error("Private network addresses are not allowed.");
  }

  url.protocol = "https:";
  url.hostname = hostname;
  url.hash = "";
  url.port = "";
  for (const key of [...url.searchParams.keys()]) if (trackingParams.test(key)) url.searchParams.delete(key);
  if (!pathIdentityHosts.has(hostname)) {
    url.pathname = "/";
    url.search = "";
  } else {
    url.pathname = `/${url.pathname.split("/").filter(Boolean).join("/")}`;
    if (url.pathname === "/") throw new Error("Enter a specific product page on this platform.");
  }
  const meaningfulPath = pathIdentityHosts.has(hostname) ? url.pathname.toLowerCase() : "";
  const destinationUrl = url.toString().replace(/\/$/, "");
  const suggestedName = meaningfulPath ? meaningfulPath.split("/").filter(Boolean).at(-1) || hostname : hostname.split(".")[0];

  return {
    kind: "website",
    canonicalKey: `web:${hostname}${meaningfulPath}`,
    destinationUrl,
    domain: hostname,
    suggestedName,
  };
}

export const configurableDeniedHosts = deniedHosts;
