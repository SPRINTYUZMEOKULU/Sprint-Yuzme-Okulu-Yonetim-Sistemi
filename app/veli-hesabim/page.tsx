import MediaEditor from "../veli-paneli/media-editor";
import {createClient as mediaDb} from "@supabase/supabase-js";
import UiIcon from "@/app/components/ui-icon";
import Link from 'next/link';
import {loadGuardianPage} from '@/lib/guardian/page-context';
import {GuardianHeader} from '../veli-paneli/guardian-ui';
import PasswordForm from './password-form';
import '../veli-paneli/veli.css';
import './account.css';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{child?:string;previewGuardian?:string}>}){
 const {profile,data,previewGuardian}=await loadGuardianPage(await searchParams,'overview');
 const selectedId=data.selected?.id;
 const params=new URLSearchParams();
 if(selectedId)params.set("child",selectedId);
 if(previewGuardian)params.set("previewGuardian",previewGuardian);
 const guide="/portal-rehberi?from=portal&"+params.toString();
 async function permissions(selectedId:string){
  const db=mediaDb(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  const [media,primary]=await Promise.all([
   db.from("sprint_media_current").select("choices,id").eq("organization_id",profile.organization_id).eq("student_id",selectedId).maybeSingle(),
   db.from("guardian_students").select("guardian_id,guardians!inner(auth_user_id)").eq("student_id",selectedId).eq("is_primary",true).eq("portal_access",true).eq("guardians.auth_user_id",profile.id).maybeSingle()
  ]);
return (<MediaEditor key={selectedId} studentId={selectedId} previous={String(media.data?.id??0)} initial={media.data?.choices?.values||{}} editable={!previewGuardian&&!!primary.data} failed={!!media.error}/>);
 }
 return <main className="guardianShell"><GuardianHeader name={profile.full_name||'Değerli Velimiz / Kursiyerimiz'} students={data.students} selectedId={data.selected?.id} issues={data.issues} previewGuardian={previewGuardian}/><div className="guardianContent guardianAccount"><h1>Hesabım</h1><section className="vHero"><small>SPRİNT · HESAP</small><h2>{data.guardianDisplayName||profile.full_name}</h2>{data.selected&&<>Kursiyer · {data.selected.first_name} {data.selected.last_name}</>}</section><section className="vCard"><h2>Profil bilgileri</h2><div className="vLine">Kurs<b>{data.coursePackage?.name||"—"}</b></div><div className="vLine">Şube<b>{data.branch?.name||"—"}</b></div><div className="vLine">Seviye<b>{data.selected?.swimming_level||"—"}</b></div><div className="vLine">Bildirimler<Link href={`/veli-paneli?view=bildirim&child=${selectedId||""}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Ayarlar ›</Link></div></section><section className="vCard"><h2>Hesap ayarları</h2><div className="vLine"><a href="#guvenlik">Giriş ve güvenlik ›</a></div><div className="vLine"><Link href={"/veli-belgeler?"+params.toString()}>Kurallar ve belgeler ›</Link></div><div className="vLine"><Link href={guide}>Kullanım rehberi ›</Link></div></section>
 {!previewGuardian&&<a className="spExit" href="/auth/signout">Çıkış yap</a>}
 <div className="guardianAccountHeading" id="guvenlik" style={{scrollMarginTop:100}}><div><h2 className="guardianSectionTitle">Giriş ve güvenlik</h2><p className="guardianSectionLead">Giriş güvenliğinizi yönetin, portalı kolayca kullanın.</p></div></div>{selectedId?<details className="vCard"><summary>Fotoğraf ve video izinleri</summary>{await permissions(selectedId)}</details>:null}<div className="guardianAccountLayout"><section className="guardianCard">{previewGuardian?<div className="guardianPasswordIntro"><h2>Şifre değiştirme alanı</h2><p>Veli / kursiyer kendi hesabıyla giriş yaptığında mevcut şifresini doğrulayarak yeni şifre belirleyebilir. Yönetici önizlemesinde şifre değiştirme işlemi yapılamaz.</p></div>:<PasswordForm/>}</section><aside className="guardianAccountAside"><section className="guardianCard"><span className="guardianAccountTag">ORTAK HESAP</span><h2>Bir hesap, bağlı kursiyerleriniz</h2><p>Şifreniz bu hesaba bağlı tüm kursiyerler için geçerlidir. Şifre değişikliği ders, telafi, ödeme veya kursiyer bağlantılarını değiştirmez.</p></section><section className="guardianCard"><h2>Yardıma mı ihtiyacınız var?</h2><p>Mevcut şifrenizi hatırlamıyorsanız giriş ekranındaki “Şifremi unuttum” seçeneğiyle yönetime talep bırakabilirsiniz.</p><Link href={guide+"#destek"}>Giriş ve destek adımları <UiIcon name="arrowRight" size={16}/></Link><a href="https://wa.me/905518968319" target="_blank" rel="noreferrer">WhatsApp · 0551 896 83 19</a></section></aside></div></div></main>;
}
