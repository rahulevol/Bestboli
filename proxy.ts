import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";

export function proxy(request: NextRequest) {
  if (!isAdminRequest(request)) return unauthorizedAdminResponse();
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] };
