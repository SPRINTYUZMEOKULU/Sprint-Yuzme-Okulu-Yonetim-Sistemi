"use client";
import PortalCredentialManager from './portal-credential-manager';
import { normalizePortalPhone } from '@/lib/guardian/portal-recipient';

type Props = {
  guardianProfileId:string; phone:string; hasGuardianRow:boolean;
  passive?:boolean; linkedCount:number; enabled:boolean; accessible:boolean;
};

export default function GuardianPortalActions({guardianProfileId,phone,hasGuardianRow,linkedCount,enabled,accessible,passive}:Props) {
  const base = '/veliler/' + guardianProfileId;
  const account = base + '#veli-hesabi';
  if (hasGuardianRow && passive && !linkedCount) {
    const recipient=normalizePortalPhone(phone);
    const message='SPRİNT YÜZME OKULU\n\nMerhaba, kursiyer kaydınız pasif görünüyor. Ders programı, yoklama ve ders hakları yalnızca aktif kursiyerlere açıktır. Kayıt yenileme veya detaylı bilgi için SPRİNT Bilgilendirme Hattı ile görüşebilirsiniz.\n\n0551 896 83 19';
    return <section className="guardianNotice"><strong>Pasif Kursiyer</strong><p>Aktif öğrenci bağlantısı bulunmuyor.</p>
      {recipient?<a href={'https://wa.me/'+recipient.slice(1)+'?text='+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer" style={{display:'block',padding:12,border:'2px solid #078452',color:'#006d43',borderRadius:12,fontWeight:700}}>Pasif kayıt bilgilendirmesi gönder</a>:<a href={account}>Telefon bilgisini kontrol edin</a>}
    </section>;
  }
  if (!hasGuardianRow || !enabled || !accessible) {
    return <section className="guardianNotice" aria-label="Portal giriş bilgileri">
      <strong>Şifre bağlantısı için önce eksik adımları tamamlayın.</strong>
      {!hasGuardianRow ? <p><a href={account}>Ana veli kaydını kontrol edin.</a></p> : <>
        {!accessible && <p><a href={base+'#ogrenci-baglantilari'}>{linkedCount
          ? 'Bağlı aktif öğrencinin Portal erişimi seçeneğini kontrol edin.'
          : 'Doğru aktif öğrenciyi seçin ve Portal erişimi işaretliyken Öğrenciyi Bağla’ya basın.'}</a></p>}
        {!enabled && <p><a href={account}>Portal hesabı aktif seçeneğini işaretleyip Bilgileri Kaydet’e basın.</a></p>}
      </>}
    </section>;
  }
  return <PortalCredentialManager key={guardianProfileId+phone} accountId={guardianProfileId}
    phoneFix={normalizePortalPhone(phone) ? undefined : account}/>;
}
