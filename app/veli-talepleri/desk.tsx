import RestoreList from "./restore-list";
import Link from "next/link";
import {formatDisplayDateTime} from "@/lib/dates/display";
import {manageGuardianRequest} from "@/app/veliler/actions";
import ManagementResponse from "./management-response";
import RequestThread from "./request-thread";
import "./desk.css";
const statusLabels:Record<string,string>={new:"Yeni",reviewing:"İnceleniyor",approval_pending:"Yönetici Onayı",answered:"Yanıtlandı",resolved:"Çözüldü",rejected:"Reddedildi",archived:"Arşivlendi"};
const categoryLabels:Record<string,string>={group_schedule:"Grup / Saat",branch:"Şube Değişikliği",lesson:"Ders / Telafi",payment:"Ödeme / Vade",coach:"Eğitmen Görüşü",health:"Sağlık / Özel Durum",document:"Belge Talebi",feedback:"Öneri / Memnuniyet",complaint:"Şikâyet",other:"Diğer"};
const norm=(v:string)=>v.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").replace(/\s+/g," ").trim();
const date=(v:string)=>formatDisplayDateTime(new Date(v));
const scope=(s:string)=>s==="answered"?"answered":["resolved","rejected","archived"].includes(s)?"closed":"waiting";
const tabs=[["all","Tümü"],["waiting","Bekleyen"],["answered","Yanıtlanan"],["closed","Kapalı"]];
async function collect(builder:()=>any){
 const rows:any[]=[];
 for(let i=0;;i+=500){
 const {data,error}=await builder().range(i,i+499);
 if(error||!data)throw Error("Talep verisi alınamadı");
 rows.push(...data);if(data.length<500)return rows;
 }
}
async function load(db:any,org:string,q:Record<string,string|undefined>){
 const requests=await collect(()=>{
 let b=db.from("guardian_requests").select("*").eq("organization_id",org).order("updated_at",{ascending:false}).order("id");
 if(q.request)b=b.eq("id",q.request);
 if(q.student)b=b.eq("student_id",q.student);
 if(q.guardian)b=b.eq("guardian_id",q.guardian);
 return b;
 });
 const students=new Map(),replies=new Map<string,any[]>(),people=new Map();
 const staff=await collect(()=>db.from("profiles").select("id,full_name,role").eq("organization_id",org).eq("is_active",true).in("role",["owner","admin","branch_manager","registration_staff","accounting","coach"]).order("id"));
 for(const p of staff)people.set(p.id,p);
 for(let i=0;i<requests.length;i+=60){
 const chunk=requests.slice(i,i+60);
 const ids=(k:string)=>[...new Set(chunk.map(r=>r[k]).filter(Boolean))];
 const [kids,parents,thread]=await Promise.all([
 ids("student_id").length?collect(()=>db.from("students").select("id,first_name,last_name,student_number,status,phone,guardian_phone").eq("organization_id",org).in("id",ids("student_id")).order("id")):[],
 collect(()=>db.from("profiles").select("id,full_name,phone").eq("organization_id",org).in("id",[...ids("guardian_id"),...ids("responded_by")]).order("id")),
 collect(()=>db.from("guardian_request_replies").select("*").eq("organization_id",org).in("request_id",ids("id")).order("created_at",{ascending:false}).order("id"))
 ]);
 for(const k of kids)students.set(k.id,k);
 for(const p of parents)people.set(p.id,p);
 for(const m of thread){const a=replies.get(m.request_id)||[];a.push(m);replies.set(m.request_id,a)}
 }
 return {requests,students,people,replies,staff};
}
export default async function Desk({db,org,q}:{db:any;org:string;q:Record<string,string|undefined>}){
 const data=await load(db,org,q).catch(()=>null);
 if(!data)return <main className="guardianAdminPage"><p role="alert">Talepler yüklenemedi. <Link href="/veli-talepleri">Tekrar deneyin</Link></p></main>;
 const {requests,students,people,replies,staff}=data;
 const state=new URLSearchParams();
 for(const k of ["q","filter","guardian","student","page","sort"])if(q[k])state.set(k,q[k]!);
 const url=(patch:Record<string,string>={})=>{const x=new URLSearchParams(state);for(const [k,v] of Object.entries(patch))v?x.set(k,v):x.delete(k);return "/veli-talepleri?"+x};
 const filter=tabs.some(t=>t[0]===q.filter)?q.filter:"all";
 const term=norm(q.q||""),digits=term.replace(/\D/g,"").replace(/^(90|0)(?=5\d{9}$)/,"");
 const rows=requests.map(r=>{
 const s=students.get(r.student_id),g=people.get(r.guardian_id),thread=replies.get(r.id)||[];
 const name=g?.full_name||g?.phone||"Veli bilgisi eksik",kid=s?[s.first_name,s.last_name].join(" "):"Genel talep";
 const last=thread.find(m=>m.sender_role==="staff");
 const author=people.get(r.responded_by)?.full_name||last?.author_name;
 const grant=String(r.guardian_response||last?.body||"").match(/^Verilen ek süre: (\d+ gün) · (\d{2}\.\d{2}\.\d{4} – \d{2}\.\d{2}\.\d{4})\nDönüş: (\d{2}\.\d{2}\.\d{4})$/m);
 const text=norm([name,kid,s?.student_number,r.subject,r.description,r.request_number,categoryLabels[r.category],author,r.guardian_response,...thread.flatMap(m=>[m.author_name,m.body])].join(" "));
 const phone=digits.length>=3&&/^[+()\d .-]+$/.test(term)&&[g?.phone,s?.phone,s?.guardian_phone].some(n=>n&&n.replace(/\D/g,"").includes(digits));
 const at:string=[r.updated_at,r.created_at,thread[0]?.created_at].filter(Boolean).sort().pop();
 return {r,s,g,name,kid,thread,author,grant,at,match:text.includes(term)||phone};
 }).filter(x=>q.request||x.match&&(filter==="all"||scope(x.r.status)===filter)).sort((a,b)=>(Date.parse(b.at)-Date.parse(a.at))*(q.sort==="old"?-1:1));
 const pages=Math.max(1,Math.ceil(rows.length/12)),page=q.request?1:Math.min(pages,Math.max(1,Math.floor(Number(q.page)||1)));
 return <main className="guardianAdminPage"><div className="tdesk">
 <header><h1>{q.request?"Talep ayrıntısı":"Veli Talep Merkezi"}</h1><Link href={q.request?url():"/veliler"}>{q.request?"← Liste":"← Veliler"}</Link></header>
 {q.saved&&<p role="status">{q.saved}</p>}{q.error&&<p role="alert">{q.error}</p>}
 {!q.request&&<>
 <form className="tfind" action="/veli-talepleri">{Array.from(state).filter(([k])=>k!=="q"&&k!=="page").map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}<input key={q.q||""} type="search" name="q" defaultValue={q.q} aria-label="Taleplerde ara" placeholder="Taleplerde veli, öğrenci veya no ara"/><button>Ara</button></form>
 <RestoreList identity={state.toString()}/><nav>{tabs.map(([k,label])=><Link key={k} aria-current={filter===k?"page":undefined} href={url({filter:k,page:""})}>{label}</Link>)}</nav>
 <div className="tline"><span>{rows.length} talep</span><Link href={url({sort:q.sort==="old"?"":"old",page:""})}>{q.sort==="old"?"En eski önce ↑":"Son güncellenenler ↓"}</Link>{(term||q.student||q.guardian)&&<Link href="/veli-talepleri">Temizle</Link>}</div></>}
 {!rows.length&&<p>Talep bulunamadı. <Link href="/veli-talepleri">Tüm talepler</Link></p>}
 {rows.slice((page-1)*12,page*12).map(({r,s,g,kid,name,thread,author,grant,at})=>{
 const badge=<span className={"tbadge "+scope(r.status)}>{statusLabels[r.status]||r.status}</span>;
 if(!q.request)return <Link className="tcard" key={r.id} prefetch={false} href={url({request:r.id})}>
 <div className="tline"><b>{name}</b><time>{date(at)}</time></div>
 <small>Öğrenci · {kid}{s?.status==="passive"?" · Pasif":""}</small>
 <div className="tsub">{r.subject}</div>
 {grant&&<strong className="tgreen">{grant[1]} verildi · {grant[2]}</strong>}
 {r.guardian_response&&<div className="tclip">{author||"Yönetim"} · {r.guardian_response}</div>}
 <div className="tline">{badge}<small>{categoryLabels[r.category]||r.category}</small><strong>Ayrıntı →</strong></div></Link>;
 return <section key={r.id} id={"talep-"+r.id}>
 <div className="tcard"><div className="tline"><small>{r.request_number} · {categoryLabels[r.category]||r.category}</small>{badge}</div>
 <dl><dt>Veli</dt><dd>{name}</dd><dt>Öğrenci</dt><dd>{kid}{s?.status==="passive"?" · Pasif":""}</dd><dt>Yanıtlayan</dt><dd>{author||(r.guardian_response?"Yönetim":"Henüz yanıt yok")}</dd><dt>Son işlem</dt><dd>{date(at)}</dd></dl>
 {s&&<Link href={"/ogrenciler/"+s.id}>Öğrenci Dosyasını Aç →</Link>}</div>
 {grant&&<div className="tgrant"><b>VERİLEN EK SÜRE</b><div className="tline"><strong>{grant[1]}</strong>{grant[2]}</div>Derslere dönüş · {grant[3]}</div>}
 <div className="tline"><b>Yazışma geçmişi</b><small>En yeni önce ↓</small></div>
 <RequestThread request={r} replies={thread} guardianPhone={g?.phone} recipient={name}/>
 <div className="tcard"><div className="tline"><b>{name}</b><time>{date(r.created_at)}</time></div><h3>{r.subject}</h3><p>{r.description}</p></div>
 <details className="tcard"><summary>Yanıt yaz · {name}</summary><form key={r.updated_at} action={manageGuardianRequest} className="guardianForm"><input type="hidden" name="list_state" value={state.toString()}/><input type="hidden" name="request_id" value={r.id}/><input type="hidden" name="expected_updated_at" value={r.updated_at}/><label>Durum<select name="status" defaultValue={r.status}>{Object.entries(statusLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Öncelik<select name="priority" defaultValue={r.priority}><option value="low">Düşük</option><option value="normal">Normal</option><option value="high">Önemli</option><option value="urgent">Acil</option></select></label><label>Atanan personel<select name="assigned_to" defaultValue={r.assigned_to||""}><option value="">Atama yok</option>{(staff||[]).map((p:any)=><option key={p.id} value={p.id}>{p.full_name} · {p.role}</option>)}</select></label><label>Kurum içi not<textarea name="internal_note" rows={3} defaultValue={r.internal_note||""}/></label><ManagementResponse key={r.updated_at} previous={r.guardian_response||""} id={r.id} version={r.updated_at}/></form></details></section>
 })}
 {!q.request&&pages>1&&<div className="tline">{page>1&&<Link href={url({page:String(page-1)})}>← Önceki</Link>}{page} / {pages}{page<pages&&<Link href={url({page:String(page+1)})}>Sonraki →</Link>}</div>}
 </div></main>
}