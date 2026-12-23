"use server";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { revalidatePath } from "next/cache";
export async function clearPeriod() {
 const user=await requireProfile(["owner","admin"]);
 if(!user.organization_id) throw new Error("Kurum bulunamadı");
 const {data,error}=await documentAdmin().rpc("close_resolved_finance_days",{p_org:user.organization_id});
 revalidatePath("/fatura-merkezi/guvenli");
 return error?"Kontrol tamamlanamadı. Listeyi yenileyin.":data?"Tamamlanan günler arşivlendi.":"Arşivlenecek tamamlanmış dönem yok veya açık işlem var.";
}
