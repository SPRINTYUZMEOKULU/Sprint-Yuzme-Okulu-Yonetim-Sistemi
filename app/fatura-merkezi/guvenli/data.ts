import "server-only";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { hasDocumentDetails } from "@/lib/payments/document-state";

export async function paymentForms(archive = false) {
  const profile = await requireProfile(["owner", "admin", "accounting"]);
  if (!profile.organization_id) throw new Error("Kurum bulunamadı");
  const db = documentAdmin();
  const [period, branches] = await Promise.all([
    db.from("secure_payment_periods").select("visible_from").eq("organization_id",profile.organization_id).maybeSingle(),
    db.from("branches").select("id,name").eq("organization_id",profile.organization_id),
  ]);
  if(period.error) throw new Error("Dönem bilgisi yüklenemedi.");
  if (branches.error) throw new Error("Şubeler yüklenemedi.");
  const branchNames = new Map(branches.data.map(branch => [branch.id, String(branch.name)] as const));
  async function batch(offset: number) {
    let query = db.from("payment_document_requests")
      .select("id,status,document_number,document_status,payment_id,form_opened_at,expires_at,created_at,student_id,recipient_name,recipient_type,tax_identity_number,tax_office,address,city,district,postal_code,email,phone,customer_consent_at,customer_completed_at,students(first_name,last_name,guardian_name,branch_id)")
      .eq("organization_id", profile.organization_id!).neq("status","cancelled");
    if(archive && !period.data) return [];
    if(period.data) query=archive ? query.lt("created_at",period.data.visible_from) : query.gte("created_at",period.data.visible_from);
    const result=await query
      .order("created_at",{ascending:false}).order("id").range(offset,offset+499);
    if (result.error) throw new Error("Formlar yüklenemedi");
    return result.data.map(row => {
      const person = Array.isArray(row.students) ? row.students[0] : row.students;
      return {...row, guardian: String(person?.guardian_name || ""), branchId: String(person?.branch_id || ""), branch: branchNames.get(person?.branch_id) || "", name: [person?.first_name,person?.last_name].filter(Boolean).join(" "), complete: hasDocumentDetails(row)};
    });
  }
  const rows = await batch(0);
  for (let offset=500; rows.length===offset; offset+=500) rows.push(...await batch(offset));
  return rows;
}
export function matchesForm(complete:boolean, filter:string) {
  return filter==="eksik" ? !complete : filter==="tam" ? complete : true;
}

export function matchesContact(row: {name: string; guardian: string; branchId: string}, query: string, branch: string) {
  const search = query.trim().toLocaleLowerCase("tr-TR");
  return (!branch || row.branchId === branch) && [row.name, row.guardian].some(name => name.toLocaleLowerCase("tr-TR").includes(search));
}
