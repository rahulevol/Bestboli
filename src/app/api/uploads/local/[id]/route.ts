import { getLocalUpload } from "@/lib/storage";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const { id } = await params;
  if (!/^[0-9a-f-]+\.(jpg|png|webp)$/.test(id)) return new Response(null, { status: 404 });
  const upload = getLocalUpload(id);
  if (!upload) return new Response(null, { status: 404 });
  const body = upload.bytes.buffer.slice(upload.bytes.byteOffset, upload.bytes.byteOffset + upload.bytes.byteLength) as ArrayBuffer;
  return new Response(body, {
    headers: {
      "Content-Type": upload.contentType,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
