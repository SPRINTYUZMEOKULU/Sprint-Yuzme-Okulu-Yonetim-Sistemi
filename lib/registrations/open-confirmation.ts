import { registrationAccess } from "@/app/veliler/registration-access";
import { navigateWhatsapp } from "@/lib/messaging/current-recipient";
export async function openConfirmation(ids:string[],phone:string,text:string,popup:Window|null){
 try{
  const link=await registrationAccess(ids,phone);
  if(!link.ok)throw Error(link.message);
  const body=text+"\n\n*SprintOS · Şifre oluştur ve giriş yap*\n"+window.location.origin+link.setupPath+"\n_Tek kullanımlık bağlantınızı paylaşmayın._";
  if(body.length>4000)throw Error("Mesaj çok uzun. Kursiyerleri ayrı seçin.");
  navigateWhatsapp(popup,"https://wa.me/"+("90"+phone.replace(/\D/g,"").slice(-10))+"?text="+encodeURIComponent(body));
  return link.dispatchId;
 }catch(e){popup?.close();throw e;}
}
