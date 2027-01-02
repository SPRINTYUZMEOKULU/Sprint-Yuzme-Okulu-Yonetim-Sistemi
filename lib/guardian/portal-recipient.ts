export function normalizePortalPhone(value: unknown) {
    let digits = String(value || "").replace(/\D/g, "");
    if (digits.startsWith("0090")) digits = digits.slice(4);
    if (digits.startsWith("90") && digits.length === 12) digits = digits.slice(2);
    if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
    return /^5\d{9}$/.test(digits) ? `+90${digits}` : "";
}

type StudentContact = {
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    guardian_name?: string | null;
    guardian_phone?: string | null;
    guardian_email?: string | null;
};

export function resolvePortalRecipient(student: StudentContact, group?: { name?: string | null; course_type?: string | null } | null) {
    const guardianName = student.guardian_name?.trim() || "";
    const guardianPhone = normalizePortalPhone(student.guardian_phone);
    const groupType = [group?.course_type, group?.name].join(" ").toLocaleLowerCase("tr-TR");
    const adult = /yetişkin|yetiskin|adult|master/.test(groupType);
    const useSelf = adult && !(guardianName && guardianPhone);
    const fullName = useSelf ? [student.first_name, student.last_name].filter(Boolean).join(" ").trim() : guardianName;
    const phone = useSelf ? normalizePortalPhone(student.phone) : guardianPhone;
    const label = useSelf ? "Kursiyerin" : "Velinin";
    return {
        fullName,
        phone,
        email: useSelf ? "" : student.guardian_email?.trim().toLowerCase() || "",
        relationship: useSelf ? "Kendisi" : "Veli",
        error: !fullName ? `${label} adı kayıtlı değil.` : !phone ? `${label} geçerli cep telefonu kayıtlı değil.` : "",
    };
}

// Only for new primary contacts. Never override a guardian's later opt-out.
export async function initialPortalConsent(db:any, org:string, ids:string[], phone:string) {
  const target=normalizePortalPhone(phone);
  if(!target || !ids.length) return false;
  const {data,error}=await db.from("registration_consents")
    .select("student_id,registration_for,whatsapp_permission,form_snapshot,accepted_at")
    .eq("organization_id",org).in("student_id",ids)
    .order("accepted_at",{ascending:false,nullsFirst:false});
  if(error || !data) return false;
  return ids.every(id=>{
    const rows=data.filter((item:any)=>item.student_id===id);
    const latest=rows[0];
    if(!latest?.accepted_at || latest.whatsapp_permission!==true || rows[1]?.accepted_at===latest.accepted_at) return false;
    const snapshot=latest.form_snapshot;
    const signed=latest.registration_for==="child"?snapshot?.guardian:latest.registration_for==="adult"?snapshot?.student:null;
    return normalizePortalPhone(signed?.phone)===target;
  });
}
