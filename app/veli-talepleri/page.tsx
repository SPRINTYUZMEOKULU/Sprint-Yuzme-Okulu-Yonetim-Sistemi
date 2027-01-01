import Desk from "./desk";
import GlobalMobileNav from "@/app/components/global-mobile-nav";
import ManagementResponse from "./management-response";
import RequestThread, {loadRequestThreads} from "./request-thread";
import {loadGuardianPage} from "@/lib/guardian/page-context";
import { formatDisplayDateTime } from "@/lib/dates/display";
import { getGuardianContext } from "@/lib/guardian/data";
import Link from "next/link";
import { GuardianHeader } from "@/app/veli-paneli/guardian-ui";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import UstGezinme from "@/app/components/UstGezinme";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import PendingSubmitButton from "@/app/ogrenciler/[id]/pending-submit-button";
import { createGuardianRequest, manageGuardianRequest } from "@/app/veliler/actions";
import "@/app/veliler/guardian-management.css";
import "@/app/veli-paneli/veli.css";

export const dynamic="force-dynamic";
const statusLabels:Record<string,string>={new:"Yeni",reviewing:"İnceleniyor",approval_pending:"Yönetici Onayı",answered:"Yanıtlandı",resolved:"Çözüldü",rejected:"Reddedildi",archived:"Arşivlendi"};
const categoryLabels:Record<string,string>={group_schedule:"Grup / Saat",branch:"Şube Değişikliği",lesson:"Ders / Telafi",payment:"Ödeme / Vade",coach:"Eğitmen Görüşü",health:"Sağlık / Özel Durum",document:"Belge Talebi",feedback:"Öneri / Memnuniyet",complaint:"Şikâyet",other:"Diğer"};
function adminClient(){const u=process.env.NEXT_PUBLIC_SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw new Error("Supabase bağlantısı yok.");return createAdminClient(u,k,{auth:{persistSession:false,autoRefreshToken:false}})}
function fmt(v:string){return formatDisplayDateTime(new Date(v))}

export default async function GuardianRequestsPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 const query=await searchParams;
 if(query.previewGuardian)return <GuardianRequestsPreview query={query}/>;
 const profile=await requireProfile(["owner","admin","branch_manager","registration_staff","accounting","coach","guardian"]);const guardian=profile.role==="guardian";
 const context=guardian?await getGuardianContext(profile.id,query.child,"access",undefined,profile):null;
 if(guardian&&query.child&&!context?.students.some(c=>c.id===query.child))return <main className="guardianShell"><Link href={"/veli-paneli?child="+encodeURIComponent(query.child)}>Kayıt durumunu kontrol et →</Link></main>;
 const db=guardian?await createClient():adminClient();const org=profile.organization_id!;
 if(!guardian)return <><GlobalMobileNav managementRequests/><UstGezinme/><Desk db={db} org={org} q={query}/></>;
 const pageSize=12;
 const currentPage=query.request?1:Math.min(100000,Math.max(1,Math.floor(Number(query.page)||1)));
 const pageUrl=(page:number)=>{
   const params=new URLSearchParams({page:String(page)});
   for(const k of ["child","guardian","student"])if(query[k])params.set(k,query[k]!);
   return "/veli-talepleri?"+params;
 };
 const requestQuery=db.from("guardian_requests").select("*").eq("organization_id",org).order("created_at",{ascending:false}).order("id",{ascending:false}).range((currentPage-1)*pageSize,currentPage*pageSize);
 if(guardian){requestQuery.eq("guardian_id",profile.id);const ids=context!.students.map(s=>s.id);requestQuery.in("student_id",ids.length?ids:["00000000-0000-0000-0000-000000000000"]);}else if(query.guardian)requestQuery.eq("guardian_id",query.guardian);
 if(query.student)requestQuery.eq("student_id",query.student);
 if(guardian&&context?.selected)requestQuery.eq("student_id",context.selected.id);
 if(query.request)requestQuery.eq("id",query.request);
 const [requestsRes,staffRes]=await Promise.all([
  requestQuery,
  guardian?Promise.resolve({data:[]}):db.from("profiles").select("id,full_name,role").eq("organization_id",org).eq("is_active",true).in("role",["owner","admin","branch_manager","registration_staff","accounting","coach"]),
 ]);
 const hasNext=(requestsRes.data?.length||0)>pageSize;
 const requests=(requestsRes.data||[]).slice(0,pageSize);
 const studentIds=[...new Set(requests.map(r=>r.student_id).filter(Boolean))];
 const guardianIds=[...new Set(requests.map(r=>r.guardian_id).filter(Boolean))];
 const [studentsRes,guardiansRes,threads]=await Promise.all([
  guardian?Promise.resolve({data:context!.students}):studentIds.length?db.from("students").select("id,first_name,last_name,student_number,branch_id,status").eq("organization_id",org).in("id",studentIds):Promise.resolve({data:[]}),
  !guardian&&guardianIds.length?db.from("profiles").select("id,full_name,phone").eq("organization_id",org).eq("role","guardian").in("id",guardianIds):Promise.resolve({data:[]}),
  loadRequestThreads(requests,org),
 ]);
 const visibleStudents=studentsRes.data||[];
 const studentMap=new Map(visibleStudents.map((s:any)=>[s.id,s]));
 const guardianMap=new Map((guardiansRes.data||[]).map((g:any)=>[g.id,g]));
 const pager=!query.request&&(hasNext||currentPage>1)?<nav className="requestPager" aria-label="Talep sayfaları">
  {currentPage>1&&<Link prefetch={false} href={pageUrl(currentPage-1)}>← Önceki</Link>}
  <strong>Sayfa {currentPage}</strong>
  {hasNext&&<Link prefetch={false} href={pageUrl(currentPage+1)}>Sonraki →</Link>}
 </nav>:null;
 const shell=<main className="guardianAdminPage"><div className="guardianAdminWrap"><header className="guardianHero"><div><small>SPRİNTOS · TALEP VE GÖRÜŞ</small><h1>{guardian?"Taleplerim":"Veli Talep Merkezi"}</h1><p>{guardian?"Sorunuzu veya talebinizi yönetime güvenli biçimde iletin.":"Veli taleplerini görevlendirin, cevaplayın ve sonuçlandırın."}</p></div><div className="guardianHeroActions"><Link href={guardian?`/veli-paneli${context?.selected?`?child=${context.selected.id}`:""}`:query.request?"/veli-talepleri":"/veliler"}>{!guardian&&query.request?"Tüm Talepler":"Geri Dön"}</Link></div></header>{query.saved?<div className="guardianNotice">{query.saved}</div>:null}{query.error?<div className="guardianNotice error">{query.error}</div>:null}{requestsRes.error?<div className="guardianNotice error">Talepler şu anda yüklenemedi. Lütfen daha sonra tekrar deneyin.</div>:null}
 {guardian?<section className="guardianPanel"><div className="vLine"><h2>Görüşmeler</h2><b>{requestsRes.error?"—":requests.filter((r:any)=>!["resolved","rejected","archived"].includes(r.status)).length+" açık talep (bu sayfada)"}</b></div><details className="spNew" open={Boolean(query.error)}><summary>Yeni talep oluştur</summary><form action={createGuardianRequest} className="guardianForm sprintRequest"><input type="hidden" name="child" value={context?.selected?.id || ""}/><label>İlgili öğrenci<select name="student_id" required defaultValue={context?.selected?.id || ""}><option value="">Öğrenci seçiniz</option>{visibleStudents.map((s:any)=><option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}</select></label><label>Kategori<select name="category">{Object.entries(categoryLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Öncelik<select name="priority"><option value="normal">Normal</option><option value="high">Önemli</option><option value="urgent">Acil</option><option value="low">Düşük</option></select></label><label>Konu<input name="subject" placeholder="Talebinizin konusu" required maxLength={200}/></label><label>Açıklama<textarea name="description" placeholder="Talebinizi kısaca açıklayın…" rows={4} required/></label><PendingSubmitButton disabled={!visibleStudents.length} className="guardianButton primary sendRequest" pendingText="Gönderiliyor…"><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m21 3-7 18-4-7-7-4 18-7ZM10 14 21 3"/></svg>Talep gönder</PendingSubmitButton></form></details></section>:null}
 {pager}<section className="guardianRequestList" style={{marginTop:16}}>{requests.map((r:any)=>{const s:any=studentMap.get(r.student_id);const g:any=guardianMap.get(r.guardian_id);return <article className={`guardianRequest ${r.priority}`} id={`talep-${r.id}`} key={r.id}><div className="guardianRequestHead"><div>{!guardian&&s?.status==="passive"&&<span className="guardianPill">Pasif Kursiyer</span>}<small>{r.request_number} · {categoryLabels[r.category]||r.category}</small><h3>{r.subject}</h3></div><span className="guardianPill">{statusLabels[r.status]||r.status}</span></div><div className="guardianRequestMeta"><span>{s?`${s.first_name} ${s.last_name}`:"Genel talep"}</span>{g?<span>{g.full_name||g.phone}</span>:null}<span>{fmt(r.created_at)}</span><span>Öncelik: {({low:"Düşük",normal:"Normal",high:"Önemli",urgent:"Acil"} as Record<string,string>)[r.priority]||r.priority}</span></div><p style={guardian?{background:"#e7f1ff",padding:14,borderRadius:"16px 16px 4px 16px",marginLeft:"7%",overflowWrap:"anywhere"}:undefined}>{r.description}</p><RequestThread request={r} replies={(threads.data||[]).filter((reply:any)=>reply.request_id===r.id)} error={Boolean(threads.error)} guardian={guardian} guardianPhone={g?.phone}/>{!guardian&&r.internal_note?<div className="guardianInternal"><b>Kurum içi not</b><p>{r.internal_note}</p></div>:null}{!guardian?<form key={r.updated_at} action={manageGuardianRequest} className="guardianForm"><input type="hidden" name="request_id" value={r.id}/><input type="hidden" name="expected_updated_at" value={r.updated_at}/><label>Durum<select name="status" defaultValue={r.status}>{Object.entries(statusLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Öncelik<select name="priority" defaultValue={r.priority}><option value="low">Düşük</option><option value="normal">Normal</option><option value="high">Önemli</option><option value="urgent">Acil</option></select></label><label>Atanan personel<select name="assigned_to" defaultValue={r.assigned_to||""}><option value="">Atama yok</option>{(staffRes.data||[]).map((p:any)=><option key={p.id} value={p.id}>{p.full_name} · {p.role}</option>)}</select></label><label>Kurum içi not<textarea name="internal_note" rows={3} defaultValue={r.internal_note||""}/></label><ManagementResponse key={r.updated_at} previous={r.guardian_response||""} id={r.id} version={r.updated_at}/></form>:null}</article>})}{!requests.length&&!requestsRes.error?<div className="guardianEmpty">Henüz talep bulunmuyor.</div>:null}</section>{pager}</div></main>;
 return guardian?<div className="guardianShell"><GuardianHeader name={profile.full_name || "Değerli Velimiz"} issues={context!.issues} students={context!.students} selectedId={context?.selected?.id}/>{shell}</div>:<><GlobalMobileNav managementRequests/><UstGezinme/>{shell}</>;
}

async function GuardianRequestsPreview({query}:{query:Record<string,string|undefined>}){
 const {profile,data,previewGuardian}=await loadGuardianPage(query,"access");
 const {data:requests,error:requestsError}=await adminClient().from("guardian_requests").select("*").eq("organization_id",profile.organization_id).eq("guardian_id",profile.id).order("created_at",{ascending:false}).limit(200);
 const visible=(requests||[]).filter((request:any)=>!request.student_id||data.students.some(student=>student.id===request.student_id)&&(!data.selected||request.student_id===data.selected.id));
 const threads=await loadRequestThreads(visible,profile.organization_id!);
 return <main className="guardianShell"><GuardianHeader name={profile.full_name||"Veli"} students={data.students} selectedId={data.selected?.id} previewGuardian={previewGuardian} issues={data.issues}/><div className="guardianContent"><h1 className="guardianSectionTitle">Taleplerim</h1><section className="vCard"><h2>Görüşmeler</h2>{!requestsError&&<p>{visible.filter((r:any)=>!["resolved","rejected","archived"].includes(r.status)).length} açık talep</p>}</section><p className="guardianSectionLead">Yönetici önizlemesi: yeni talep oluşturulmaz. Yanıt ve durumları Veli Talep Merkezi üzerinden yönetin.</p><Link className="guardianPortalButton" href={`/veli-talepleri?guardian=${profile.id}`}>Yönetici Talep Merkezine Git</Link><section style={{marginTop:20}}>{requestsError?<p className="guardianDataNotice" role="alert">Talepler şu anda yüklenemedi.</p>:null}{visible.map((request:any)=><article className="messageCard" id={`talep-${request.id}`} key={request.id}><h2>{request.subject}</h2><p>{request.description}</p><span className="guardianPill blue">{statusLabels[request.status]||request.status}</span><RequestThread request={request} replies={(threads.data||[]).filter((reply:any)=>reply.request_id===request.id)} error={Boolean(threads.error)} preview/></article>)}{!visible.length&&!requestsError?<p>Henüz talep bulunmuyor.</p>:null}</section></div></main>;
}
