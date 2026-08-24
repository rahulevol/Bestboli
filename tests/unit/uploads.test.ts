import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { inspectImageUpload, safeImagePath, validateImageUpload } from "@/lib/uploads";

describe("image upload validation", () => {
  it("accepts only bounded JPEG, PNG, and WEBP files", () => {
    expect(validateImageUpload({ name: "product.webp", type: "image/webp", size: 200_000 }, "product-image").extension).toBe("webp");
    expect(() => validateImageUpload({ name: "product.svg", type: "image/svg+xml", size: 100 }, "product-image")).toThrow(/JPEG/i);
    expect(() => validateImageUpload({ name: "large.jpg", type: "image/jpeg", size: 10_000_000 }, "product-image")).toThrow(/smaller/i);
  });

  it("uses generated paths instead of user-controlled filenames", () => {
    const path = safeImagePath("product-image", "png", "../../listing-123");
    expect(path).toMatch(/^products\/listing-123\/[0-9a-f-]+\.png$/);
    expect(path).not.toContain("..");
  });

  it("sniffs contents and enforces useful product dimensions", async () => {
    const png = await sharp({
      create: { width: 800, height: 800, channels: 4, background: "#304ffe" },
    }).png().toBuffer();
    const file = new File([png], "safe.png", { type: "image/png" });
    await expect(inspectImageUpload(file, "product-image")).resolves.toMatchObject({ extension: "png", dimensions: { width: 800, height: 800 } });
    const truncatedHeader = new Uint8Array(24);
    truncatedHeader.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    truncatedHeader.set([0, 0, 3, 32], 16);
    truncatedHeader.set([0, 0, 3, 32], 20);
    await expect(inspectImageUpload(
      new File([truncatedHeader], "truncated.png", { type: "image/png" }),
      "product-image",
    )).rejects.toThrow(/truncated|corrupt|decodable/i);
  });

  it("decodes and re-encodes uploads so trailing polyglot bytes are discarded", async () => {
    const png = await sharp({
      create: { width: 800, height: 800, channels: 4, background: "#ffffff" },
    }).png().toBuffer();
    const marker = Buffer.from("<script>alert('polyglot')</script>");
    const inspected = await inspectImageUpload(
      new File([png, marker], "product.png", { type: "image/png" }),
      "product-image",
    );
    expect(Buffer.from(inspected.bytes).includes(marker)).toBe(false);
    await expect(sharp(inspected.bytes).metadata()).resolves.toMatchObject({ format: "png", width: 800, height: 800 });
  });
});
