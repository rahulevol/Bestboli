import { ZodError, type ZodType } from "zod";
import { reportError } from "@/lib/logger";

export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) throw new Error("Content-Type must be application/json.");
  return schema.parse(await request.json());
}

export function apiError(error: unknown, status = 400): Response {
  if (error instanceof ZodError) return Response.json({ error: error.issues[0]?.message || "Invalid request." }, { status });
  if (status >= 500) {
    reportError("api_request_failed", error, { status });
    return Response.json({ error: "Request failed." }, { status });
  }
  return Response.json({ error: error instanceof Error ? error.message : "Request failed." }, { status });
}
