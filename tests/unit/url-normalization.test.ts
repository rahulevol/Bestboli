import { describe, expect, it } from "vitest";
import { normalizeDestination } from "@/lib/url/normalize";

describe("destination normalization", () => {
  it("collapses normal websites to one hostname identity", () => {
    const first = normalizeDestination("https://www.Example.com/pricing/?utm_source=launch#team");
    const second = normalizeDestination("example.com");
    expect(first.canonicalKey).toBe("web:example.com");
    expect(first.canonicalKey).toBe(second.canonicalKey);
    expect(first.destinationUrl).toBe("https://example.com");
  });

  it.each(["@OpenAI", "x.com/OpenAI", "twitter.com/openai", "https://x.com/openai?ref=home"])("normalizes X profile %s", (input) => {
    expect(normalizeDestination(input)).toMatchObject({ canonicalKey: "x:@openai", domain: "x.com" });
  });

  it("preserves meaningful GitHub product paths", () => {
    expect(normalizeDestination("https://github.com/OpenAI/Codex?utm_source=test")).toMatchObject({ canonicalKey: "web:github.com/openai/codex", destinationUrl: "https://github.com/OpenAI/Codex" });
  });

  it.each(["bit.ly/not-safe", "https://discord.gg/example", "file:///etc/passwd", "http://localhost:3000"])("rejects restricted destination %s", (input) => {
    expect(() => normalizeDestination(input)).toThrow();
  });
});
