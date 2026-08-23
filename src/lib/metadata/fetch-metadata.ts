import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { load } from "cheerio";
import { isPublicIp } from "@/lib/security/ip";

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const TOTAL_TIMEOUT_MS = 6_000;

type RawResponse = { status: number; headers: http.IncomingHttpHeaders; body: Buffer };

async function resolvePublic(hostname: string) {
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => !isPublicIp(entry.address))) throw new Error("Destination does not resolve to a public address.");
  return addresses[0];
}

async function requestPinned(url: URL): Promise<RawResponse> {
  const resolved = await resolvePublic(url.hostname);
  const transport = url.protocol === "https:" ? https : http;
  return await new Promise((resolve, reject) => {
    const req = transport.request(
      url,
      {
        method: "GET",
        headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "BestBoliMetadataBot/1.0" },
        lookup: (_hostname, _options, callback) => callback(null, resolved.address, resolved.family),
        timeout: 2_500,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        response.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > MAX_BYTES) response.destroy(new Error("Metadata response is too large."));
          else chunks.push(chunk);
        });
        response.on("end", () => resolve({ status: response.statusCode || 0, headers: response.headers, body: Buffer.concat(chunks) }));
      },
    );
    req.setTimeout(TOTAL_TIMEOUT_MS, () => req.destroy(new Error("Metadata request timed out.")));
    req.on("error", reject);
    req.end();
  });
}

async function fetchHtml(url: URL, redirects = 0): Promise<{ html: string; finalUrl: URL }> {
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error("Unsupported redirect protocol.");
  const response = await requestPinned(url);
  if (response.status >= 300 && response.status < 400 && response.headers.location) {
    if (redirects >= MAX_REDIRECTS) throw new Error("Too many metadata redirects.");
    return fetchHtml(new URL(response.headers.location, url), redirects + 1);
  }
  const contentType = String(response.headers["content-type"] || "").toLowerCase();
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) throw new Error("Destination is not an HTML page.");
  if (response.status < 200 || response.status >= 300) throw new Error(`Destination returned HTTP ${response.status}.`);
  return { html: response.body.toString("utf8"), finalUrl: url };
}

function cleanText(value: string | undefined, maximum: number): string | null {
  const clean = value?.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, maximum) : null;
}

export async function fetchPublicMetadata(destinationUrl: string) {
  const start = new URL(destinationUrl);
  const { html, finalUrl } = await fetchHtml(start);
  const $ = load(html);
  const title = cleanText($("meta[property='og:title']").attr("content"), 120) || cleanText($("title").first().text(), 120) || finalUrl.hostname;
  const description = cleanText($("meta[property='og:description']").attr("content"), 280) || cleanText($("meta[name='description']").attr("content"), 280);
  const faviconHref = $("link[rel~='icon']").first().attr("href");
  let faviconUrl: string | null = null;
  try { faviconUrl = faviconHref ? new URL(faviconHref, finalUrl).toString() : new URL("/favicon.ico", finalUrl).toString(); } catch { faviconUrl = null; }
  return { title, description, faviconUrl, finalUrl: finalUrl.toString() };
}
