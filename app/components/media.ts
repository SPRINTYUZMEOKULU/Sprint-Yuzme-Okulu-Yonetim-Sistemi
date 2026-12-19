export const channels = {
 capture:"Fotoğraf ve video çekimi",
 web:"SPRİNT web sitelerinde yayın",
 instagram:"Instagram paylaşımı",
 facebook:"Facebook paylaşımı",
 google:"Google İşletme Profili ve Haritalar",
 ads:"Ücretli dijital tanıtım reklamları (Meta ve Google)"
};
export const mediaKeys=Object.keys(channels) as (keyof typeof channels)[];
export type Choices=Partial<Record<keyof typeof channels,"yes"|"no">>;
export const notice="SPRİNT Yüzme Okulu, eğitim ve etkinliklerde tanıtım amacıyla fotoğraf ve video çekebilir. Yalnızca izin verdiğiniz kanallarda yayın yapılabilir. İnternet yayınları herkese açık olabilir, platform sağlayıcıları tarafından yurt dışında işlenebilir ve başkaları tarafından kopyalanabilir. Seçimleriniz kayıt ve ders hakkını etkilemez. Boş bırakılan alan izin sayılmaz. İzninizi istediğiniz zaman veli panelinden veya kayıt ekibine başvurarak geri çekebilir, yayımlanmış içeriklerin kaldırılmasını isteyebilirsiniz.";
export const authority="Kendi adıma veya çocuğun yasal temsilcisi olarak seçtiğim kullanımlara açık rıza veriyorum.";
export function mediaSnapshot(fields:Record<string,unknown>){
 const values:Choices={};
 for(const k of mediaKeys){
  const value=fields["media_"+k];
  if(value==="no"||value==="yes")values[k]=value;
 }
 if(mediaKeys.some(k=>values[k]==="yes")&&(values.capture!=="yes"||fields.mediaAuthority!=="yes"))throw new Error("Çekim iznini ve yasal temsilci beyanını kontrol edin.");
 return {version:"SPRINT-MEDIA-1",values,notice,channels,authority,confirmed:fields.mediaAuthority==="yes"};
}
export function mediaSummary(values:Choices){
 const count=mediaKeys.filter(k=>values[k]==="yes").length;
 if(!count)return mediaKeys.some(k=>values[k]==="no")?"Yayın izni yok":"İzin alınmadı";
 if(values.capture!=="yes")return "Yayın izni yok";
 return count===1?"Yalnızca çekim":count===mediaKeys.length?"Tüm kanallara izinli":"Sınırlı izin · "+(count-1)+" kanal";
}
