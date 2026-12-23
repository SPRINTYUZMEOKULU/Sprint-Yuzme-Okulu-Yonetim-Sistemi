type RequestState={
 mismatch?:string;
 status:string; paid:boolean; payment_id:string|null; document_status:string; document_number:string|null;
 provider_document_id:string|null; expires_at:string; form_opened_at:string|null; customer_completed_at:string|null;
 customer_consent_at:string|null; complete:boolean; sentAt?:string; manual:boolean; approval?:string;
};
export function stamp(value?:string|null){
 return value?new Date(value).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"";
}
export function progress(r:RequestState,now=Date.now()){
 const issued=Boolean(r.document_number || ["document_created","document_sent"].includes(r.status));
 const expired=!(Date.parse(r.expires_at)>now);
 const review=Boolean(r.mismatch||r.manual||r.approval||r.provider_document_id||r.document_status!=="not_created"||r.status==="error"||r.status==="document_pending"||r.payment_id&&!r.paid);
 const share=!issued&&!review&&!expired&&!r.complete&&!r.customer_completed_at&&!r.customer_consent_at&&
   ((r.status==="payment_received"&&r.paid)||(r.status==="waiting_customer"&&!r.payment_id));
 const label=issued?"Makbuz kayıtlı":r.manual?"İşNet kaydını kontrol edin":r.approval==="not_sent"?"Yönetici ön onayı kayıtlı":r.mismatch?"Tahsilat kontrolü":review?"İşlemi kontrol edin":
   r.complete?(r.paid?"Makbuz kontrolü":"Tahsilat eşleştirme"):expired?"Bağlantının süresi doldu":!share?"Bilgileri kontrol edin":
   r.form_opened_at?"Form açıldı":r.sentAt?"Gönderim kaydedildi":"Bağlantı hazır";
 const note=issued?"Yeni makbuz oluşturmayın.":r.mismatch?r.mismatch+" Dekontu ve kasa kaydını kontrol edin. Tekrar ödeme istemeyin.":review?"Yeni işlemden önce talep ayrıntılarını inceleyin.":
   r.complete?(r.paid?"Kesimden önce İşNet kayıtlarını kontrol edin.":"Mevcut ödemeyi kontrol edin."):
   !share?"Mevcut talebi inceleyin.":r.form_opened_at?"Form açıldı, onaylı yanıt bekleniyor.":r.sentAt?"Personel gönderimi kaydetti. Teslimat doğrulanmadı.":
   r.paid?"Gönderim kaydı yok. Yalnızca belge bilgilerini isteyin.":"Gönderim kaydı yok. Alıcıyı kontrol ederek bağlantıyı paylaşın.";
 const endingSoon=share && Date.parse(r.expires_at)-now<=86400000;
 return {issued,expired,share,endingSoon,label,note};
}