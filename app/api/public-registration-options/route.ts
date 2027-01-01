import { publicOptionsResponse } from "@/lib/registrations/public-options";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function GET() { return publicOptionsResponse(); }
