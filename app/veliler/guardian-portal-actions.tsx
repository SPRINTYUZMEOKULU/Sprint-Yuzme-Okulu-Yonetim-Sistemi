"use client";
import PortalCredentialManager from './portal-credential-manager';
import { normalizePortalPhone } from '@/lib/guardian/portal-recipient';

type Props = {
  guardianProfileId:string; phone:string; hasGuardianRow:boolean;
  linkedCount:number; enabled:boolean; accessible:boolean;
};

export default function GuardianPortalActions({guardianProfileId,phone,hasGuardianRow,linkedCount,enabled,accessible}:Props) {
  const base = '/veliler/' + guardianProfileId;
  const account = base + '#veli-hesabi';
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
