import { describe, expect, it } from "vitest";
import { GET } from "@/app/go/[slug]/route";

describe("outbound redirect", () => {
  it("redirects only to the validated destination stored on a listing", async () => {
    const response = await GET(new Request("http://localhost/go/northstar-ai"), { params: Promise.resolve({ slug: "northstar-ai" }) });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://northstar-ai.example/");
  });
});
