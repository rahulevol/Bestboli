import { getServiceClient, hasDatabaseConfig } from "@/lib/data/public-repository";
import { inspectImageUpload, safeImagePath, type UploadKind } from "@/lib/uploads";

type LocalUpload = { bytes: Uint8Array; contentType: string };
export type ProductImageClaim = { originalPath: string; claimPath: string; claimUrl: string };

const globalUploads = globalThis as typeof globalThis & { __bestBoliUploads?: Map<string, LocalUpload> };
const localUploads = globalUploads.__bestBoliUploads ??= new Map<string, LocalUpload>();

export async function storeImageUpload(file: File, kind: UploadKind, ownerId?: string): Promise<{ path: string; url: string | null }> {
  const { extension, bytes, contentType } = await inspectImageUpload(file, kind);
  const path = safeImagePath(kind, extension, ownerId);
  if (!hasDatabaseConfig()) {
    if (process.env.NODE_ENV === "production") throw new Error("Image storage is not configured.");
    const id = path.split("/").at(-1)!;
    localUploads.set(id, { bytes, contentType });
    return { path: `local:${id}`, url: `/api/uploads/local/${encodeURIComponent(id)}` };
  }
  const bucket = "product-images";
  const { error } = await getServiceClient().storage.from(bucket).upload(path, bytes, { contentType, upsert: false, cacheControl: "3600" });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  const { data } = getServiceClient().storage.from(bucket).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

export function getLocalUpload(id: string): LocalUpload | null {
  if (process.env.NODE_ENV === "production") return null;
  return localUploads.get(id) || null;
}


export async function claimStagedProductImage(path: string, url: string): Promise<ProductImageClaim | null> {
  if (!hasDatabaseConfig()) return null;
  const match = /^products\/unassigned\/([0-9a-f-]{36}\.(?:jpg|png|webp))$/i.exec(path);
  if (!match) throw new Error("The product image is not in the staging area.");
  const bucket = getServiceClient().storage.from("product-images");
  if (bucket.getPublicUrl(path).data.publicUrl !== url) throw new Error("The staged product image URL is invalid.");
  const claimPath = `products/claims/${match[1]}`;
  const { error } = await bucket.move(path, claimPath);
  if (error) throw new Error(`Could not claim the staged product image: ${error.message}`);
  return { originalPath: path, claimPath, claimUrl: bucket.getPublicUrl(claimPath).data.publicUrl };
}

export async function releaseProductImageClaim(claim: ProductImageClaim): Promise<void> {
  if (!hasDatabaseConfig()) return;
  const { error } = await getServiceClient().storage.from("product-images").remove([claim.claimPath]);
  if (error) throw new Error(`Could not release the product image claim: ${error.message}`);
}

export async function finalizeProductImageClaim(
  claim: ProductImageClaim,
  listingId: string,
  submissionId: string,
): Promise<{ path: string; url: string }> {
  if (!hasDatabaseConfig()) throw new Error("Image storage is not configured.");
  if (!/^[0-9a-f-]{36}$/i.test(listingId) || !/^[0-9a-f-]{36}$/i.test(submissionId)) throw new Error("Invalid product image owner.");
  const filename = claim.claimPath.split("/").at(-1)!;
  const finalPath = `products/${listingId}/${filename}`;
  const client = getServiceClient();
  const bucket = client.storage.from("product-images");
  const finalUrl = bucket.getPublicUrl(finalPath).data.publicUrl;
  const { error: moveError } = await bucket.move(claim.claimPath, finalPath);
  if (moveError) {
    // A Storage move can commit even when its response is lost. Confirm the
    // destination before deciding whether it is safe to continue.
    const { data: finalObjects, error: inspectError } = await bucket.list(`products/${listingId}`, {
      limit: 10,
      search: filename,
    });
    if (inspectError) throw new Error(`Product image move could not be confirmed: ${moveError.message}`);
    if (!(finalObjects || []).some((entry) => entry.name === filename)) {
      throw new Error(`Could not finalize the product image: ${moveError.message}`);
    }
  }

  let finalizeMessage = "Unknown database error";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { error } = await client.rpc("finalize_product_image_claim", {
        p_listing_id: listingId,
        p_submission_id: submissionId,
        p_expected_path: claim.claimPath,
        p_final_path: finalPath,
        p_final_url: finalUrl,
      });
      if (!error) return { path: finalPath, url: finalUrl };
      finalizeMessage = error.message;
    } catch (error) {
      finalizeMessage = error instanceof Error ? error.message : finalizeMessage;
    }
  }

  const { data, error: reconciliationError } = await client.from("products")
    .select("product_image_path")
    .eq("listing_id", listingId)
    .maybeSingle();
  if (reconciliationError) {
    // Never move the object back when the database commit state is unknown.
    throw new Error(`Product image finalization could not be confirmed: ${finalizeMessage}`);
  }
  if (data?.product_image_path === finalPath) return { path: finalPath, url: finalUrl };
  if (data?.product_image_path === claim.claimPath) {
    const { error: rollbackError } = await bucket.move(finalPath, claim.claimPath);
    if (rollbackError) throw new Error(`Product image rollback failed after database rejection: ${rollbackError.message}`);
    throw new Error(`Could not record the finalized product image: ${finalizeMessage}`);
  }
  throw new Error(`Product image finalization is in an unknown state: ${finalizeMessage}`);
}

export async function purgeUnclaimedProductImages(olderThanHours = 24): Promise<number> {
  if (!hasDatabaseConfig()) return 0;
  if (!Number.isFinite(olderThanHours) || olderThanHours < 1) throw new Error("Invalid product-image retention window.");
  const client = getServiceClient();
  const bucket = client.storage.from("product-images");
  const { error: draftError } = await client.rpc("queue_abandoned_marketplace_drafts", {});
  if (draftError) throw new Error(`Could not queue abandoned marketplace drafts: ${draftError.message}`);
  const cutoff = Date.now() - olderThanHours * 60 * 60 * 1_000;
  const candidates: string[] = [];
  for (const prefix of ["products/unassigned", "products/claims"]) {
    for (let offset = 0; offset < 10_000; offset += 1_000) {
      const { data: objects, error: listError } = await bucket.list(prefix, {
        limit: 1_000,
        offset,
        sortBy: { column: "created_at", order: "asc" },
      });
      if (listError) throw new Error(`Could not inspect staged product images: ${listError.message}`);
      for (const entry of objects || []) {
        const createdAt = Date.parse(entry.created_at || "");
        if (/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(entry.name) && Number.isFinite(createdAt) && createdAt < cutoff) {
          candidates.push(`${prefix}/${entry.name}`);
        }
      }
      if ((objects || []).length < 1_000) break;
    }
  }

  const claimed = new Set<string>();
  for (let offset = 0; offset < candidates.length; offset += 50) {
    const chunk = candidates.slice(offset, offset + 50);
    const { data, error } = await client.from("products").select("product_image_path").in("product_image_path", chunk);
    if (error) throw new Error(`Could not reconcile staged product images: ${error.message}`);
    for (const row of data || []) {
      if (typeof row.product_image_path === "string") claimed.add(row.product_image_path);
    }
  }
  const orphaned = candidates.filter((path) => !claimed.has(path));
  for (let offset = 0; offset < orphaned.length; offset += 50) {
    const { error: removeError } = await bucket.remove(orphaned.slice(offset, offset + 50));
    if (removeError) throw new Error(`Could not purge staged product images: ${removeError.message}`);
  }

  const { data: queued, error: queueError } = await client.from("storage_cleanup_queue")
    .select("path")
    .eq("bucket", "product-images")
    .order("queued_at")
    .limit(1_000);
  if (queueError) throw new Error(`Could not load the product image cleanup queue: ${queueError.message}`);
  const queuedPaths = (queued || []).map((entry) => entry.path).filter((path): path is string => typeof path === "string");
  for (let offset = 0; offset < queuedPaths.length; offset += 50) {
    const chunk = queuedPaths.slice(offset, offset + 50);
    const { error: removeError } = await bucket.remove(chunk);
    if (removeError) throw new Error(`Could not delete abandoned product images: ${removeError.message}`);
    const { error: dequeueError } = await client.from("storage_cleanup_queue").delete().in("path", chunk);
    if (dequeueError) throw new Error(`Could not complete the product image cleanup queue: ${dequeueError.message}`);
  }
  return orphaned.length + queuedPaths.length;
}
