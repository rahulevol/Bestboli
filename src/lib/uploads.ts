import { randomUUID } from "node:crypto";
import sharp, { type Metadata, type OutputInfo } from "sharp";

export type UploadKind = "product-image";
export interface ImageDimensions { width: number; height: number }

const MIME_EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export function validateImageUpload(file: Pick<File, "name" | "size" | "type">, kind: UploadKind): { extension: string; maxBytes: number } {
  if (kind !== "product-image") throw new Error("Unsupported upload type.");
  const extension = MIME_EXTENSIONS.get(file.type.toLowerCase());
  if (!extension) throw new Error("Only JPEG, PNG, and WEBP images are allowed.");
  const configuredMb = Number(process.env.PRODUCT_IMAGE_MAX_MB || 4);
  if (!Number.isFinite(configuredMb) || configuredMb <= 0 || configuredMb > 20) throw new Error("Image upload limit is configured incorrectly.");
  const maxBytes = Math.floor(configuredMb * 1024 * 1024);
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > maxBytes) throw new Error(`Image must be smaller than ${configuredMb} MB.`);
  return { extension, maxBytes };
}

export function safeImagePath(kind: UploadKind, extension: string, ownerId?: string): string {
  if (!/^(jpg|png|webp)$/.test(extension)) throw new Error("Unsupported image extension.");
  const prefix = "products";
  const scopedOwner = ownerId?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "unassigned";
  return `${prefix}/${scopedOwner}/${randomUUID()}.${extension}`;
}

export async function inspectImageUpload(file: File, kind: UploadKind): Promise<{
  extension: string;
  contentType: string;
  dimensions: ImageDimensions;
  bytes: Uint8Array;
}> {
  const { extension, maxBytes } = validateImageUpload(file, kind);
  const input = Buffer.from(await file.arrayBuffer());
  const expectedFormat = extension === "jpg" ? "jpeg" : extension;
  let metadata: Metadata;
  try {
    metadata = await sharp(input, {
      animated: false,
      failOn: "error",
      limitInputPixels: 40_000_000,
      sequentialRead: true,
    }).metadata();
  } catch {
    throw new Error("The image contents are truncated, corrupt, or not a decodable image.");
  }
  if (metadata.format !== expectedFormat) throw new Error("The image contents do not match its declared file type.");
  if ((metadata.pages || 1) !== 1) throw new Error("Animated or multi-page images are not allowed.");

  let encoded: { data: Buffer; info: OutputInfo };
  try {
    const decoded = sharp(input, {
      animated: false,
      failOn: "error",
      limitInputPixels: 40_000_000,
      sequentialRead: true,
    }).rotate();
    encoded = extension === "jpg"
      ? await decoded.jpeg({ quality: 90, progressive: true }).toBuffer({ resolveWithObject: true })
      : extension === "png"
        ? await decoded.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
        : await decoded.webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
  } catch {
    throw new Error("The image could not be safely decoded and normalized.");
  }

  const { width, height } = encoded.info;
  if (width <= 0 || height <= 0 || width > 12_000 || height > 12_000) throw new Error("Image dimensions are invalid.");
  if (encoded.data.byteLength > maxBytes) throw new Error("The normalized image exceeds the configured upload limit.");
  const minimum = Number(process.env.PRODUCT_IMAGE_MIN_DIMENSION || 800);
  if (!Number.isSafeInteger(minimum) || minimum < 1 || minimum > 4_000) throw new Error("Product image dimension requirement is configured incorrectly.");
  if (Math.min(width, height) < minimum) throw new Error(`Product images must be at least ${minimum}px on the shortest side.`);
  return {
    extension,
    contentType: extension === "jpg" ? "image/jpeg" : `image/${extension}`,
    dimensions: { width, height },
    bytes: new Uint8Array(encoded.data),
  };
}
