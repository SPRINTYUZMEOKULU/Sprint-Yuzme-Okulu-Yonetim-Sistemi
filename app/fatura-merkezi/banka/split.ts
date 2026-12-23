"use server";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
export async function splitBank(form:FormData){
 const user=await requireProfile(["owner","admin"]);
 const ids=form.getAll("request").map(String);
 const path="/fatura-merkezi/banka";
 if(!user.organization_id || ids.length<2 || ids.length>20 || form.get("confirm")!=="on") redirect(path+"?split=error");
 const {error,data}=await documentAdmin().rpc("split_received_bank",{p_org:user.organization_id,p_actor:user.id,p_entry:String(form.get("entry")),p_requests:ids});
 if(error||data!==ids.length) redirect(path+"?split=error");
 revalidatePath(path);
 revalidatePath("/odeme-bilgileri/belgeler");
 redirect(path+"?status=linked&split=done");
}
