import { registrationAccess } from "@/app/veliler/registration-access";
import { navigateWhatsapp } from "@/lib/messaging/current-recipient";
async function prepare(ids:string[],phone:string,text:string){
  const link=await registrationAccess(ids,phone);
  if(!link.ok)throw Error(link.message);
  const body=text+"\n\n*Şifrenizi oluşturun*\n"+window.location.origin+link.setupPath+"\n_Tek kullanımlık bağlantınızı paylaşmayın._";
  if(body.length>4000)throw Error("Mesaj çok uzun. Kursiyerleri ayrı seçin.");
  return {body,id:link.dispatchId};
}
export async function shareCard(ids:string[],phone:string,text:string){
 const fallback="Bu cihazda kartı indirip WhatsApp fotoğraf açıklamasına metni ekleyin.";
 if(!navigator.share||!navigator.canShare) throw Error(fallback);
 const response=await fetch("/sprint-onay.png");
 if(!response.ok||!response.headers.get("content-type")?.startsWith("image/png"))throw Error("Kart yüklenemedi.");
 const files=[new File([await response.blob()],"Sprint-Onay.png",{type:"image/png"})];
 if(!navigator.canShare({files,text})) throw Error(fallback);
 const {body,id}=await prepare(ids,phone,text);
 await navigator.share({files,text:body});
 return id;
}
export async function openConfirmation(ids:string[],phone:string,text:string,popup:Window|null){
 try{
  const {body,id}=await prepare(ids,phone,text);
  navigateWhatsapp(popup,"https://wa.me/"+("90"+phone.replace(/\D/g,"").slice(-10))+"?text="+encodeURIComponent(body));
  return id;
 }catch(e){popup?.close();throw e;}
}
