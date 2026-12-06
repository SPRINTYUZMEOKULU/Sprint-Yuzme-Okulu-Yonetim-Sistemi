import { loadRenewalDecisionQueue } from "@/lib/enrollment/renewal-decision-queue";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const profile = await requireProfile(["owner", "admin", "branch_manager", "registration_staff", "accounting"]);
    if (!profile.organization_id) return NextResponse.json({ ok: true, items: [] });

    const supabase = await createClient();
    const organizationId = profile.organization_id;

    // Tüm ekranlar aynı merkezi normal ders bakiyesini okur.
    const { error: syncError } = await supabase.rpc("sync_scheduled_used_lessons", { p_organization_id: organizationId });
    if (syncError) throw syncError;

    const items = await loadRenewalDecisionQueue(supabase, organizationId);
    return NextResponse.json({ ok: true, count: items.length, items: items.slice(0, 100) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Yenileme karar listesi alınamadı." }, { status: 500 });
  }
}
