"use server";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { revalidatePath } from "next/cache";
export async function clearPeriod() {
  const profile=await requireProfile(["owner","admin"]);
  if(!profile.organization_id) throw new Error("Kurum bilgisi bulunamadı.");
  const {error,data}=await documentAdmin().from("secure_payment_periods").update({visible_from:new Date().toISOString()}).eq("organization_id",profile.organization_id).select("organization_id").single();
  if(error || !data) throw new Error("Aktif liste temizlenemedi.");
  revalidatePath("/fatura-merkezi/guvenli");
}
