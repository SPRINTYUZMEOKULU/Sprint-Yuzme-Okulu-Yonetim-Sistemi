import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export function refreshStudentOperations(studentIds: string[]) {
  for (const route of ["/operasyon-plani", "/yoklama", "/yoklama/aylik", "/yoklama/gecmis", "/ogrenciler", "/raporlar", "/", "/veli-paneli", "/veli-devam", "/veli-gelisim", "/personel-puantaj/ogrenci-takibi"]) revalidatePath(route);
  for (const id of studentIds) revalidatePath(`/ogrenciler/${id}`);
}

export async function assignStudentLevel(organizationId: string, profileId: string, studentIds: string[], requestedLevel: unknown) {
  const supabase = await createClient();

  const { data: validStudents, error: studentError } = await supabase
    .from("students")
    .select("id,swimming_level")
    .eq("organization_id", organizationId)
    .eq("is_deleted", false)
    .in("id", studentIds);

  if (studentError) {
    return NextResponse.json({ error: studentError.message }, { status: 500 });
  }

  const validIds = (validStudents || []).map((item) => item.id);
  if (validIds.length !== studentIds.length) {
    return NextResponse.json({ error: "Seçili kursiyer bulunamadı." }, { status: 404 });
  }

  const level = typeof requestedLevel === "string" ? requestedLevel.trim().slice(0, 100) : "";
  if (!level) {
    return NextResponse.json({ error: "Seviye seçilmelidir." }, { status: 400 });
  }

  const { data: levelRow, error: levelLookupError } = await supabase
    .from("swimming_levels")
    .select("id,name,is_active")
    .eq("organization_id", organizationId)
    .eq("name", level)
    .limit(1)
    .maybeSingle();

  if (levelLookupError) {
    return NextResponse.json({ error: levelLookupError.message }, { status: 500 });
  }

  const canonicalLevel = levelRow;
  if (!canonicalLevel || !canonicalLevel.is_active) {
    return NextResponse.json({ error: "Aktif bir seviye seçin. Seviye Yönetimi ekranını kullanın." }, { status: 400 });
  }

  const { data: currentMemberships, error: membershipLookupError } = await supabase
    .from("student_group_memberships")
    .select("id,student_id,level_id")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .in("student_id", validIds);

  if (membershipLookupError) {
    return NextResponse.json({ error: membershipLookupError.message }, { status: 500 });
  }

  const studentChanges = (validStudents || [])
    .filter((student) => student.swimming_level !== canonicalLevel.name)
    .map((student) => student.id);
  const membershipChanges = (currentMemberships || [])
    .filter((membership) => membership.level_id !== canonicalLevel.id)
    .map((membership) => membership.id);

  if (studentChanges.length) {
    const { data, error } = await supabase
      .from("students")
      .update({ swimming_level: canonicalLevel.name })
      .eq("organization_id", organizationId)
      .in("id", studentChanges)
      .select("id");
    if (error || data?.length !== studentChanges.length) {
      return NextResponse.json({ error: error?.message || "Seviye değişikliği doğrulanamadı." }, { status: 500 });
    }
  }

  if (membershipChanges.length) {
    const { data, error } = await supabase
      .from("student_group_memberships")
      .update({ level_id: canonicalLevel.id })
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .in("id", membershipChanges)
      .select("id");
    if (error || data?.length !== membershipChanges.length) {
      return NextResponse.json({ error: error?.message || "Grup üyeliğindeki seviye doğrulanamadı." }, { status: 500 });
    }
  }

  const changedIds = Array.from(new Set([
    ...studentChanges,
    ...(currentMemberships || [])
      .filter((membership) => membershipChanges.includes(membership.id))
      .map((membership) => membership.student_id),
  ]));
  if (changedIds.length) await supabase.from("student_timeline_events").insert(
    changedIds.map((studentId) => ({
      organization_id: organizationId,
      student_id: studentId,
      event_type: "level_updated",
      title: "Yüzme seviyesi güncellendi",
      description: canonicalLevel.name,
      created_by: profileId,
    })),
  );

  const { data: verifiedStudents, error: verifyStudentError } = await supabase
    .from("students")
    .select("id,swimming_level")
    .eq("organization_id", organizationId)
    .in("id", validIds);
  if (verifyStudentError || verifiedStudents?.length !== validIds.length ||
    verifiedStudents.some((student) => student.swimming_level !== canonicalLevel.name)) {
    return NextResponse.json({ error: verifyStudentError?.message || "Seviye ataması doğrulanamadı." }, { status: 500 });
  }

  const { data: verifiedMemberships, error: verifyMembershipError } = await supabase
    .from("student_group_memberships").select("id,level_id")
    .eq("organization_id", organizationId).eq("is_active", true).in("student_id", validIds);
  if (verifyMembershipError || verifiedMemberships?.some((row) => row.level_id !== canonicalLevel.id)) {
    return NextResponse.json({ error: "Grup üyeliği seviyesi yeniden doğrulanamadı." }, { status: 500 });
  }
  refreshStudentOperations(validIds);

  return NextResponse.json({
    ok: true,
    updated: changedIds.length,
    unchanged: validIds.length - changedIds.length,
    appliedIds: validIds,
    action: "level",
    level_id: canonicalLevel.id,
    level: canonicalLevel.name,
  });
}
