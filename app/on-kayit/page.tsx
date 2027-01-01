import Image from "next/image";
import { publicRegistrationSettings } from "@/lib/settings/public";

import PreRegistrationForm from "./pre-registration-form";
import PreRegEnhancements from "./pre-reg-enhancements";

import "./on-kayit.css";
import "./form-gorunumu.css";

export const dynamic = "force-dynamic";
export default async function PreRegistrationPage({
  searchParams,
}: {
  searchParams: Promise<{ sube?: string | string[]; utm_source?: string | string[]; kurs?: string | string[] }>;
}) {
  const { sube, kurs, utm_source } = await searchParams;
  const source = typeof utm_source === "string" ? utm_source.toLowerCase().trim().replace(/^www\./,"") : "";
  const isMeltem = sube === "meltem" || (!sube && ["meltemyuzmekursu.com", "konyaaltiyuzmekursu.net"].includes(source));
  const isMuratpasa = sube === "muratpasa" || (!sube && ["muratpasayuzmekursu.com", "larayuzmekursu.com"].includes(source));
  const preferredCourseType = kurs === "cocuk"
    ? "Çocuk Yüzme Kursu"
    : kurs === "yetiskin" ? "Yetişkin Yüzme Kursu" : undefined;
  const { brand, registration } = await publicRegistrationSettings();
  const schoolLogo = (
    <a className="swimSchoolLogo" href="https://sprintyuzmekursu.com/">
      <Image unoptimized priority src={String(brand.logo_url || "/sprint-logo.png?v=6")}
        alt={String(brand.display_name)} width={88} height={88} />
    </a>
  );
  return (
    <main className="preRegPage">
      <PreRegEnhancements />
      <section className="preRegShell">
        <header className="swimHead">
          {schoolLogo}
          <details>
            <summary aria-label="Menü">☰</summary>
            <nav>
              <strong>Butik gruplar · Uzman antrenörler · Hızlı dönüş</strong>
              <a href="https://sprintyuzmekursu.com/">Ana sayfa</a>
              <a href="/login">SprintOS girişi</a>
              {!!brand.phone && <a href={"tel:"+String(brand.phone).replace(/[^+0-9]/g,"")}>{String(brand.phone)}</a>}
              <a href="https://sprintyuzmekursu.com/gizlilik-politikasi/">Kişisel verilerin korunması</a>
            </nav>
          </details>
        </header>
        <div className="preRegContent">

          {registration.public_enabled ? <PreRegistrationForm schoolLogo={schoolLogo} preferredBranchName={isMuratpasa ? "Süleyman Erol Olimpik" : isMeltem ? "Meltem Hasan Subaşı" : undefined} preferredCourseType={preferredCourseType} /> : <div role="status" style={{padding:24,borderRadius:16,background:"#eef5ff",lineHeight:1.7}}>{String(registration.closed_text)}</div>}
          <footer style={{marginTop:24,fontSize:12,lineHeight:1.8,color:"#5e7189"}}>
            {registration.public_enabled ? <p>{String(registration.welcome_text)}</p> : null}
            <strong>{String(brand.legal_name || brand.display_name)}</strong>
            {brand.phone ? <div>{String(brand.phone)}</div> : null}
            {brand.email ? <div>{String(brand.email)}</div> : null}
            {brand.website ? <div><a href={String(brand.website)} rel="noreferrer">{String(brand.website)}</a></div> : null}
            {brand.address ? <div>{String(brand.address)}</div> : null}
          </footer>
        </div>
      </section>
    </main>
  );
}
