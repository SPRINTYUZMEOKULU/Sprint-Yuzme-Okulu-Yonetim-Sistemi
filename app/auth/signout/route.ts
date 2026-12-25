import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  if (request.headers.has("next-router-prefetch") || request.headers.has("rsc") ||
      /prefetch/i.test([request.headers.get("purpose"), request.headers.get("sec-purpose")].join(" "))) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const supabase = await createClient();
  await supabase.auth.signOut();
  return new NextResponse(null, { status: 303, headers: { Location: "/login", "Cache-Control": "no-store" } });
}
