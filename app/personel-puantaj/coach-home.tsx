import Arrival from "./arrival";
import Link from "next/link";
import NotificationSettingsClient from "@/app/ayarlar/bildirimler/notification-settings-client";
import UstGezinme from "@/app/components/UstGezinme";
import type { CurrentProfile } from "@/lib/auth/profile";
import PersonelPuantajClient, { type CoachSection } from "./personel-puantaj-client";
import "./personel-puantaj.css";

export default function CoachHome({ profile, preview, initialDate, initialSection }: {
  profile: CurrentProfile;
  initialDate?: string;
  initialSection?: CoachSection;
  preview?: { id: string; name: string; profileId: string | null };
}) {
  const firstName = (preview?.name || profile.full_name)?.trim().split(/\s+/)[0];
  return (
    <>
      <UstGezinme />
      <main className="ppPage ppCoachHome">
        <div className="ppShell">
          <header className="ppHeader">
            <div>
              <p className="ppEyebrow">{preview ? "Antrenör paneli · Yönetici görünümü" : "Antrenör paneli"}</p>
              <h1>{preview?.name || (firstName ? `Merhaba, ${firstName} Hoca` : "Ders programı")}</h1>
            </div>
            {preview ? <Link className="ppBack" href="/personel-puantaj">← Antrenörler</Link> : profile.is_super_user ? <Link href="/?yonetim=1" className="ppBack">Yönetim Ekranı</Link> : null}
          </header>
          {!preview && <><Link className="ppBack" href="/ekip">Ekip mesajları ›</Link><Arrival/></>}
          {preview ? (
            <details className="ppCoachNotifications ppPreviewSettings">
              <summary>Personel ayarları</summary>
              <nav className="ppPreviewTools" aria-label="Personel düzenleme">
                {preview.profileId ? <Link className="ppBack" href={`/kullanicilar-ve-yetkiler?profile=${preview.profileId}`}>Personel bilgileri</Link> : null}
                <Link className="ppBack" href={`/personel-puantaj/ucret-ayarlari#personel-${preview.id}`}>Ücret bilgileri</Link>
              </nav>
            </details>
          ) : null}
          {!preview ? <nav className="ppHeaderActions" aria-label="Öğrenci takibi">
            <Link className="ppBack" href="/personel-puantaj/ogrenci-takibi">Gelişim dosyaları ve Sprint Asistan ›</Link>
          </nav> : null}
          <PersonelPuantajClient key={preview?.id} currentRole="coach" coachHome previewStaffId={preview?.id} initialDate={initialDate} initialSection={initialSection} />
          {!preview ? <details className="ppCoachNotifications">
            <summary>Telefon bildirimlerini aç veya test et</summary>
            <Arrival settings/><NotificationSettingsClient />
          </details> : null}
        </div>
      </main>
    </>
  );
}
