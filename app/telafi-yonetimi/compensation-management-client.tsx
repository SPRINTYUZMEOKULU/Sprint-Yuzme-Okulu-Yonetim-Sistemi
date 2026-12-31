"use client";
import MakeupCompletion,{SavedNotice} from "@/app/components/makeup-completion";
import { Icons as SprintIcons } from "@/app/components/dashboard-icons";
import {formatDisplayDate} from "@/lib/dates/display";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import MakeupReminders from "../ders-operasyonlari/makeup-reminders";
import CompensationPlanEditor from "../ogrenciler/[id]/compensation-plan-editor";
import {poolClosed,filterMakeups,type ManagedMakeup,type MakeupSchedule,type MakeupGroup,type MakeupBranch} from "@/lib/students/compensation-management";
const tabs=[['reserved','Telafi bekleyenler'],['planned','Planlı'],['notifications','Mesajlar'],['completed','Tamamlanan'],['cancelled','İptal Edilen']] as const;
type Tab=typeof tabs[number][0];
type Data={closures?:string[];items:ManagedMakeup[];schedules:MakeupSchedule[];groups:MakeupGroup[];branches:MakeupBranch[];canDelete:boolean;truncated?:boolean};
const empty:Data={items:[],schedules:[],groups:[],branches:[],canDelete:false};
const name=(item:ManagedMakeup)=>[item.student?.first_name,item.student?.last_name].filter(Boolean).join(' ')||'Kursiyer';
async function request(url:string,options?:RequestInit){
 const response=await fetch(url,{cache:'no-store',...options});
 if(response.redirected)throw new Error('Oturumunuz sona ermiş olabilir. Yeniden giriş yapın.');
 let result;try{result=await response.json();}catch{throw new Error('Sunucu yanıtı doğrulanamadı. Sayfayı yenileyip tekrar deneyin.');}
 if(!response.ok)throw new Error(result.error||'İşlem tamamlanamadı.');return result;
}
export default function CompensationManagementClient(){
 const [data,setData]=useState<Data>(empty),[tab,setTab]=useState<Tab>('reserved'),[query,setQuery]=useState(''),[branch,setBranch]=useState(''),[programDay,setProgramDay]=useState('');
 const [groupIds,setGroupIds]=useState<string[]|null>(null);
 const [sessions,setSessions]=useState<Record<string,string>>({});
 function resetSelection(){setResults([]);setSelected([]);setSchedule('');setSessions({});}
 const weekdays=['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
 const [loading,setLoading]=useState(true),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [selected,setSelected]=useState<string[]>([]),[day,setDay]=useState(''),[schedule,setSchedule]=useState(''),[prepare,setPrepare]=useState(true);
 const [start,setStart]=useState(''),[end,setEnd]=useState('');
 const special=schedule==='one_off';
 const [results,setResults]=useState<{id:string;name:string;ok:boolean;message:string}[]>([]);
 const lock=useRef(false);
 const load=useCallback(async()=>{setLoading(true);try{const result=await request('/api/compensation-management');setData(result);setLoaded(true);return true;}catch(error){setData(empty);setLoaded(false);resetSelection();setMessage(error instanceof Error?error.message:'Telafiler alınamadı.');return false;}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const [source,setSource]=useState('');
 const [slot,setSlot]=useState('');
 const [ready,setReady]=useState(false);
 const [present,setPresent]=useState(false);
 useEffect(()=>{
   if(!loaded||ready)return;
   const params=new URLSearchParams(location.search);
   const b=params.get("sube")||"",date=params.get("tarih")||"",id=params.get("oturum")||"";
   const groups=params.get("grup")?.split(",").filter(Boolean);
   const slots=(params.get("seans")||id).split(",").filter(Boolean);
   const mapped=data.schedules.filter(s=>slots.includes(s.id)).map(s=>s.group_id);
   setBranch(b);
   if(groups?.length)setGroupIds(groups);
   else if(slots.length)setGroupIds([...new Set(mapped)]);
   if((b&&!data.branches.some(row=>row.id===b))||(!groups?.length&&slots.length&&!mapped.length))
     setMessage("Seçili şube veya seans bulunamadı. Filtreleri kontrol edin.");
   if(/^\d{4}-\d{2}-\d{2}$/.test(date))setSource(date);
   setSlot(id);setPresent(params.get("yoklama")==="gelen");
   const view=tabs.find(([key])=>key===params.get("sekme"));
   if(view)setTab(view[0]);
   setReady(true);
 },[loaded,ready,data]);
 const moving=tab==='planned',bulk=moving||tab==='reserved';
 const origin=(r:ManagedMakeup)=>r.lesson_date||(r as ManagedMakeup & {source_date?:string}).source_date||'';
 const branchNameFor=(groupId:string)=>data.branches.find(b=>b.id===data.groups.find(g=>g.id===groupId)?.branch_id)?.name;
 const closed=(s:MakeupSchedule,date:string)=>data.closures?.includes(date+'|'+s.id)||poolClosed(branchNameFor(s.group_id),date,s.start_time,s.end_time);
 const allClashes=data.items.filter(r=>r.status==='planned'&&r.lesson_date&&data.schedules.some(s=>s.id===r.target_schedule_id&&closed(s,r.lesson_date||'')));

 const available=useMemo(()=>data.groups.filter(g=>
   (!branch||g.branch_id===branch)&&(!programDay||data.schedules.some(s=>
    !s.makeup_date&&s.group_id===g.id&&s.weekday!=null&&Number(s.weekday)%7===Number(programDay)
   ))),[data,branch,programDay]);
 const activeIds=available.filter(g=>groupIds===null||groupIds.includes(g.id)).map(g=>g.id);
 const scoped=(key:Tab)=>!ready?[]:filterMakeups(data.items,key,query,branch,data.groups)
   .filter(item=>(!programDay&&groupIds===null)||activeIds.includes(item.target_group_id||''))
   .filter(item=>key!=="notifications"||!allClashes.includes(item));
 const filtered=(key:Tab)=>scoped(key).filter(item=>!source||origin(item)===source);
 const rows=filtered(tab);
 const dates=Array.from(new Set([source,...scoped(tab).map(origin)].filter(Boolean))).sort().reverse();
 const clashes=filtered("planned").filter(item=>allClashes.includes(item));
 const clashDates=Array.from(new Set(clashes.map(origin))).sort().reverse();
 const context=new URLSearchParams();
 if(branch)context.set("sube",branch);
 if(source)context.set("tarih",source);
 if(slot)context.set("oturum",slot);
 if(present)context.set("yoklama","gelen");
 const backPlan="/operasyon-plani?kapsam=gruplar&"+context;
 if(groupIds!==null||programDay)context.set("grup",activeIds.join(",")||"none");
 context.set("sekme",tab);
 const cancelUrl="/ders-operasyonlari?"+context;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul'}).format(new Date());
 const weekday=day?new Date(day+'T12:00:00Z').getUTCDay():-1;
 const choices=data.schedules.filter(s=>!closed(s,day)&&!s.makeup_date&&s.weekday!=null&&Number(s.weekday)%7===weekday&&data.groups.some(g=>g.id===s.group_id&&(!branch||g.branch_id===branch)));
 const selectedRows=rows.filter(item=>item.status===tab&&selected.includes(item.id));
 const selectedGroups=Array.from(new Set(selectedRows.map(r=>r.target_group_id||'')));
 const separate=selectedGroups.length>1;
 const ownChoices=(id:string)=>choices.filter(s=>s.group_id===id);
 function ownSession(id:string){
   const options=ownChoices(id);
   return options.length===1?options[0].id:options.find(s=>s.id===sessions[id])?.id||'';
 }
 const byGroup=schedule==='by_group';
 const incomplete=byGroup?selectedGroups.some(id=>!ownSession(id)):
   special?moving||selectedGroups.includes(''):separate||!choices.some(s=>s.id===schedule);
 const problem=!selectedRows.length?'':new Set(selectedRows.map(r=>r.student_id)).size!==selectedRows.length?
   'Bir kursiyerin birden fazla hakkı seçildi. İptal tarihini seçin veya fazla seçimi kaldırın.':
   !moving&&day&&selectedRows.some(r=>origin(r)>=day)?'Telafi tarihi iptalden sonra olmalı.':
   special&&day&&start&&end&&selectedGroups.some(id=>poolClosed(branchNameFor(id),day,start,end))?'Bu saatte havuz kapalı. Başka bir saat seçin.':
   separate&&schedule&&!special&&!byGroup?'Birden fazla grup seçtiniz. Her grup için seans seçin.':'';
 function toggle(id:string){setSelected(ids=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);}
 async function plan(){
  if(problem||lock.current||!selectedRows.length||loading||!day||day<today||!schedule||incomplete)return;
  if(new Set(selectedRows.map(r=>r.student_id)).size!==selectedRows.length){setMessage("Her kursiyer için aynı seansa yalnızca bir hak seçin.");return;}
  if(special&&(!start||!end||start>=end)){
    setMessage('Tek seferlik telafi için geçerli saat aralığı girin.');return;
  }
  if(!window.confirm(`${data.branches.find(b=>b.id===branch)?.name||"Tüm şubeler"} · ${source||"Tüm tarihler"}\n${selectedRows.length} kayıt için ${day} tarihine ${moving?'taşıma':'planlama'} yapılacak. ${byGroup||special?selectedGroups.length+' grup kendi seansında. ':''}Grup ve kontenjanı kontrol ettiniz mi? Devam edilsin mi?`))return;
  lock.current=true;setBusy(true);setResults([]);setMessage('Planlama sürüyor…');
  let preparedCount=0;
  const outcomes:typeof results=[];
  try{
   for(const item of selectedRows){
    try{const result=await request('/api/compensation-management',{method:moving?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:moving?'reschedule':'plan_reserved',id:item.id,expectedGroup:item.target_group_id||null,expectedDate:origin(item),scopeBranch:branch,lesson_date:day,target_schedule_id:special?null:byGroup?ownSession(item.target_group_id||''):schedule,one_off:special?{start,end}:undefined,prepare_message:prepare})});if(result.notification)preparedCount++;outcomes.push({id:item.id,name:name(item),ok:!result.duplicate,message:result.message+(result.messageWarning||'')});}
    catch(error){outcomes.push({id:item.id,name:name(item),ok:false,message:error instanceof Error?error.message:'Sonuç doğrulanamadı; yeniden denemeden önce listeyi yenileyin.'});}
    setResults([...outcomes]);
   }
   const successes=new Set(outcomes.filter(row=>row.ok).map(row=>row.id));
   setSelected(ids=>ids.filter(id=>!successes.has(id)));
   if(successes.size===outcomes.length){setSource(day);setSlot("");setTab("planned");setSchedule("");setSessions({});setDay("");}
   setMessage(`${successes.size} hak planlandı · ${outcomes.length-successes.size} kayıt kontrol bekliyor.${prepare?' '+preparedCount+' mesaj hazırlandı.':''}`);
   await load();
  }finally{lock.current=false;setBusy(false);}
 }
 async function remove(item:ManagedMakeup){
  if(lock.current||!window.confirm('İptal edilmiş telafi kalıcı silinecek. Bu işlem geri alınamaz. Devam edilsin mi?')||!window.confirm('Kalıcı silmeyi ikinci kez onaylıyor musunuz?'))return;
  lock.current=true;setBusy(true);
  try{const result=await request('/api/compensation-management?id='+encodeURIComponent(item.id),{method:'DELETE'});setMessage(result.message);await load();}catch(error){setMessage(error instanceof Error?error.message:'Silme tamamlanamadı.');}finally{lock.current=false;setBusy(false);}
 }
 return <main className="cmShell">
  <section className="makeupHero">
    <nav aria-label="Üst menü"><button type="button" onClick={()=>{if(document.referrer.startsWith(location.origin+"/")&&history.length>1)history.back();else location.assign(backPlan)}}>← Geri</button><Link href="/">Ana Sayfa</Link><Link href={backPlan}>Operasyon Planı</Link></nav>
    <h1>Telafi Merkezi</h1>
    <nav aria-label="Telafi işlemleri"><Link href={cancelUrl}>Ders iptali</Link><a href="#hatirlatmalar">Hatırlatmalar</a><Link href="/ders-operasyonlari/gecmis">İşlem geçmişi</Link><Link href="/ogrenciler">Öğrenci Merkezi</Link></nav>
  </section>
  {message&&<div className="cmNotice" role="status"><span>{message}</span><button type="button" aria-label="Bildirimi kapat" onClick={()=>setMessage('')}>×</button></div>}
  {data.truncated&&<p className="cmWarning">Liste en yeni 1.000 kayıtla sınırlı olabilir. Eski kayıtlar için kursiyer dosyasını kontrol edin; sayaçlar bu listedeki kayıtları gösterir.</p>}
  {!!clashDates.length&&<details className="repairDates"><summary>Yeni tarih gereken telafiler ({clashes.length})</summary>{clashDates.map(date=>{
    const conflicts=clashes.filter(r=>origin(r)===date);
    return <aside className="cmWarning" key={date}><strong>{date.split('-').reverse().join('.')} · İptal edilen seans</strong>
      <p>{conflicts.length} planlı telafi için yeni tarih seçin. Eski saat için mesaj göndermeyin.</p>
      <button type="button" disabled={busy||loading} onClick={()=>{setSessions({});setSource(date);setSlot('');setTab('planned');setDay('');setSchedule('');setSelected(conflicts.map(r=>r.id));setResults([])}}>Çakışanları seç</button></aside>;
  })}</details>}
  {ready&&<div className="cmScope"><span>{data.branches.find(b=>b.id===branch)?.name||(branch?"Şube bulunamadı":"Tüm şubeler")} · {source?formatDisplayDate(source):"Tüm tarihler"} · {groupIds===null&&!programDay?"Tüm gruplar":activeIds.length+" grup"}</span>
    {(branch||source||query||programDay||groupIds!==null)&&<button type="button" disabled={busy} onClick={()=>{setBranch("");setSource("");setSlot("");setPresent(false);setGroupIds(null);setProgramDay("");setQuery("");setDay("");resetSelection()}}>Filtreleri temizle</button>}</div>}
  <nav className="cmTabs" aria-label="Telafi durumları">{tabs.map(([key,label])=><button type="button" key={key} aria-current={tab===key?'page':undefined} className={tab===key?'active':''} disabled={busy} onClick={()=>{setTab(key);setSessions({});setSelected([]);setSchedule('');setDay('');setResults([]);}}><span>{label}</span><strong>{loaded?filtered(key).length:'—'}</strong></button>)}</nav>
  <section className="cmFilters" aria-label="Telafi filtreleri"><label>Kursiyer ara<input type="search" value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);resetSelection();}} placeholder="Ad, soyad veya kursiyer numarası"/></label><label>Şube<select value={branch} disabled={busy} onChange={e=>{setSlot('');setPresent(false);setDay('');setResults([]);setMessage('');setBranch(e.target.value);setGroupIds(null);setProgramDay('');setSessions({});setSelected([]);setSchedule('');}}><option value="">Tüm şubeler</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Grubun ders günü
    <select value={programDay} disabled={busy||loading} onChange={e=>{setSlot('');setProgramDay(e.target.value);setGroupIds(null);resetSelection();}}>
      <option value="">Tüm günler</option>
      {[1,2,3,4,5,6,0].map(i=><option key={i} value={i}>{weekdays[i]}</option>)}
    </select>
  </label>
  <details style={{minWidth:0,gridColumn:'1 / -1',background:'white',border:'1px solid #c8d7e6',borderRadius:12,padding:12}}>
    <summary style={{cursor:'pointer',fontWeight:700,lineHeight:1.7}}>
      {programDay?weekdays[Number(programDay)]+' · ':''}{groupIds===null?'Tüm gruplar ('+activeIds.length+')':activeIds.length+' / '+available.length+' grup seçildi'} · Grup seç
    </summary>
    {available.length>0?<div style={{maxHeight:300,overflowY:'auto',padding:5}}>
      <label className="cmCheck" style={{minHeight:44}}><input type="checkbox" checked={activeIds.length===available.length} disabled={busy||loading}
        onChange={e=>{setSlot('');setGroupIds(e.target.checked?null:[]);resetSelection();}}/>Tümünü seç</label>
      {available.map(g=><label className="cmCheck" key={g.id} style={{minHeight:44,overflowWrap:'anywhere'}}>
        <input type="checkbox" disabled={busy||loading} checked={activeIds.includes(g.id)}
          onChange={e=>{setSlot('');setGroupIds(e.target.checked?[...activeIds,g.id]:activeIds.filter(id=>id!==g.id));resetSelection();}}/>
        {g.name}
      </label>)}
    </div>:<p>Bu filtreye uygun grup yok.</p>}
  </details><button type="button" disabled={busy||loading} onClick={()=>{resetSelection();void load()}}>{loading?'Yükleniyor…':'Listeyi Yenile'}</button></section>
  {loaded&&ready&&<div className="cmRange"><label>{moving?'Plan tarihi':tab==='reserved'?'İptal tarihi':'Ders tarihi'} <select disabled={busy} value={source} onChange={e=>{setSlot('');setSource(e.target.value);resetSelection()}}><option value="">Tüm tarihler</option>{dates.map(d=><option key={d} value={d}>{d.split('-').reverse().join('.')}</option>)}</select></label><strong>{new Set(rows.map(r=>r.student_id)).size} kişi · {rows.length} {moving?'plan':tab==='reserved'?'bekleyen hak':'kayıt'}</strong></div>}
  {bulk&&loaded&&<section className="cmPlanner" id="toplu-plan"><div><h2>{moving?'Toplu tarih değiştir':'Toplu telafi planla'}</h2><p>Aşağıdan kursiyerleri seçin. Her seçim mevcut bir telafi hakkını tarihlendirir; ilave ders hakkı oluşturmaz.</p></div><div className="cmPlanFields"><label>Telafi tarihi<input type="date" min={today} value={day} disabled={busy} onChange={e=>{setDay(e.target.value);setSchedule('');setSessions({});}}/></label><label>Şube, grup ve seans<select value={separate&&!byGroup&&!special?'':schedule} disabled={busy||!day} onChange={e=>setSchedule(e.target.value)}><option value="">Seans seçin</option><option value="by_group">Her grubu kendi seansına planla</option>{!moving&&<option value="one_off">Her gruba aynı saatte tek seferlik seans oluştur</option>}{!separate&&choices.map(s=>{const g=data.groups.find(g=>g.id===s.group_id);return <option key={s.id} value={s.id}>{s.start_time.slice(0,5)}–{s.end_time.slice(0,5)} · {g?.name} · {data.branches.find(b=>b.id===g?.branch_id)?.name}</option>;})}</select></label>{byGroup&&<small>Normal dersle aynı seansa telafi eklenemez. Gerekirse ayrı bir saat seçin.</small>}{byGroup&&selectedGroups.map(id=>{
    const options=ownChoices(id);
    return <label key={id}>{data.groups.find(g=>g.id===id)?.name||'Grup bulunamadı'}
      <select disabled={busy||!options.length} value={ownSession(id)} onChange={e=>setSessions({...sessions,[id]:e.target.value})}>
        <option value="">{options.length?'Saat seçin':'Bu tarihte seans yok'}</option>
        {options.map(s=><option key={s.id} value={s.id}>{s.start_time.slice(0,5)}–{s.end_time.slice(0,5)}</option>)}
      </select>
    </label>;
  })}
  {special&&<><label>Başlangıç saati<input type="time" value={start} disabled={busy} onChange={e=>setStart(e.target.value)}/></label><label>Bitiş saati<input type="time" value={end} disabled={busy} onChange={e=>setEnd(e.target.value)}/></label></>}</div>{day&&!choices.length&&!special&&<p className="cmWarning">Bu gün ve şube için normal seans bulunmuyor. {!moving&&'Tek seferlik telafi oluşturabilirsiniz.'}</p>}<label className="cmCheck"><input type="checkbox" checked={prepare} disabled={busy} onChange={e=>setPrepare(e.target.checked)}/>WhatsApp bilgilendirme mesajını hazırla</label>{problem&&<p className="cmWarning" role="alert">{problem}</p>}<div className="cmPlanActions"><span>{selectedGroups.length} grup · {selectedRows.length} hak seçildi</span><button type="button" disabled={!!problem||busy||loading||!selectedRows.length||!schedule||incomplete||day<today||(special&&(!start||!end||start>=end))} onClick={()=>void plan()}>{busy?'Planlanıyor…':moving?'Seçilenleri taşı':'Seçilen hakları planla'}</button></div><small>Mesajlar kendiliğinden gönderilmez. Planlama sonrası içerikleri kontrol ederek WhatsApp üzerinden gönderebilirsiniz.</small></section>}
  {results.length>0&&<section className="cmResults" aria-label="Planlama sonuçları"><h2>Planlama sonuçları</h2>{results.map(row=><p key={row.id} className={row.ok?'success':'failure'}><strong>{row.name}</strong> · {row.message}</p>)}</section>}
  {tab==="reserved"&&selectedRows.length>0&&!busy&&!loading&&<section className="compensationCard"><MakeupCompletion key={selectedRows.map(r=>r.id).sort().join(",")} remaining={selectedRows.length} rights={selectedRows.map(r=>({id:r.id,student_id:r.student_id,name:name(r),source_date:origin(r),status:r.status}))} onChanged={()=>{resetSelection();void load();}}/></section>}
  <section className="cmList" aria-busy={loading||busy}>
   {loading&&!loaded?<p className="cmEmpty">Telafiler yükleniyor…</p>:!loaded?<p className="cmEmpty">Liste alınamadı. Listeyi Yenile ile tekrar deneyin.</p>:<>
    {bulk&&rows.length>0&&<label className="cmCheck cmSelectAll"><input type="checkbox" disabled={busy||loading} checked={rows.every(row=>selected.includes(row.id))} onChange={e=>setSelected(ids=>e.target.checked?[...new Set([...ids,...rows.map(row=>row.id)])]:ids.filter(id=>!rows.some(row=>row.id===id)))}/>Görünen hakları seç ({rows.length})</label>}
    {rows.length?rows.map(item=>{const group=data.groups.find(g=>g.id===item.target_group_id);const session=data.schedules.find(s=>s.id===item.target_schedule_id);const branchName=data.branches.find(b=>b.id===group?.branch_id)?.name;
    const locationLabel = branchName && group?.name?.startsWith(branchName+' · ') ? group.name : [branchName,group?.name].filter(Boolean).join(' · ');
    return <article className="compensationCard cmCard"  key={item.id}>
     <div className="cmCardHead"><div>{bulk&&item.status===tab&&<label className="cmCheck"><input type="checkbox" aria-label={name(item)+' telafi hakkını seç'} disabled={busy||loading} checked={selected.includes(item.id)} onChange={()=>toggle(item.id)}/>{moving?'Planı seç':String(rows.filter(r=>r.status==='reserved'&&r.student_id===item.student_id).length)+' bekleyen hak · '+(origin(item).split('-').reverse().join('.')||'Tarih yok')}</label>}<small>{item.student?.student_number||'Kursiyer'}</small><h2><Link href={`/ogrenciler/${item.student_id}?tab=lessons#ders-hareketleri`}>{name(item)}</Link> <span className="sprintAge">{(item.student as {ageText?:string}|null)?.ageText || "Yaş belirtilmedi"}</span></h2><p><SprintIcons.calendar width={19} height={19} aria-hidden="true" /> {item.lesson_date?formatDisplayDate(new Date(item.lesson_date+'T12:00:00')):'Henüz tarih belirlenmedi'}{session?` · ${session.start_time.slice(0,5)}–${session.end_time.slice(0,5)}`:''}</p>{locationLabel && <p className="cmMuted"><SprintIcons.branch width={19} height={19} aria-hidden="true" /> {locationLabel}</p>}</div><span className={'compensationStatus '+item.status}>{tabs.find(([key])=>key===item.status)?.[1]||item.status}</span></div>
     <nav aria-label={name(item)+" için hızlı erişim"} className="cmQuickLinks"><Link prefetch={false} href={`/ogrenciler/${item.student_id}?tab=lessons#ders-hareketleri`}><SprintIcons.note width={19} height={19} aria-hidden="true" /> Kursiyer Dosyası</Link>
      {item.lesson_date && item.target_schedule_id && (item.status==='planned'||item.status==='completed') && <Link prefetch={false} href={`/yoklama?date=${item.lesson_date}&scheduleId=${item.target_schedule_id}`}><SprintIcons.calendar width={19} height={19} aria-hidden="true"/> Seans Yoklaması</Link>}
      <Link prefetch={false} href={`/odemeler?student=${item.student_id}`}><SprintIcons.wallet width={19} height={19} aria-hidden="true"/> Ödeme Merkezi</Link></nav>
     {item.status!=="reserved"&&!allClashes.includes(item)&&<SavedNotice id={item.id} prepared={item.status==="completed"?undefined:item.notification?.body}/>}
     {item.note&&<details className="compensationSource"><summary>Kaynak ders ve açıklama</summary><p>{item.note}</p></details>}
     {item.status==='planned' && item.lesson_date && item.lesson_date<today && <p className="cmWarning">Plan tarihi geçti. Yeni tarih vermeden önce yoklamayı kontrol edin.</p>}
     {allClashes.includes(item)&&<p className="cmWarning">Seans iptal edildi. Mesaj hazırlamadan önce tarihi değiştirin.</p>}
     {item.status!=='reserved'&&<CompensationPlanEditor key={item.id+':'+(allClashes.includes(item)?'closed':item.notification?.id||'none')} studentId={item.student_id} id={item.id} date={item.lesson_date||''} status={item.status} notification={allClashes.includes(item)?null:item.notification} canPrepare={!allClashes.includes(item)&&item.canPrepare} schedules={branch?data.schedules.filter(s=>data.groups.some(g=>g.id===s.group_id&&g.branch_id===branch)):data.schedules} groups={data.groups} branches={data.branches} onChanged={()=>void load()}/>}
     {item.status==='cancelled'&&data.canDelete&&<button type="button" className="cmDelete" disabled={busy||loading} onClick={()=>void remove(item)}>Kalıcı Sil</button>}

    </article>;}):<p className="cmEmpty">Bu bölümde seçilen filtrelere uygun telafi bulunmuyor.</p>}
   </>}
  </section>
 {bulk&&selectedRows.length>0&&<a href="#toplu-plan" className="cmJump"><SprintIcons.calendar width={20} height={20}/> {selectedRows.length} seçili · {moving?'Tarihi değiştir':'Toplu planla'}</a>}
 {ready&&<div id="hatirlatmalar" style={{scrollMarginTop:200}}><MakeupReminders key={JSON.stringify([branch,activeIds])} branchId={branch} groupIds={groupIds!==null||programDay?activeIds:undefined}/></div>}
 <style>{`
 .cmScope{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:10px 0;color:#164879;font-weight:700;font-size:14px}
 .cmScope button{background:white;color:#10549b;border:1px solid #c9dbee;min-height:44px;padding:8px 14px;border-radius:12px}
 .cmShell .makeupHero{background:linear-gradient(125deg,#092448,#0a528c);color:white;padding:16px;border-radius:20px;margin-bottom:14px}
 .cmShell .makeupHero h1{font-size:24px;color:white;margin:14px 0}
 .makeupHero nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .makeupHero nav:first-child{grid-template-columns:auto 1fr 1.35fr}
 .cmShell .makeupHero nav>*{background:#ffffff18;color:white;border:1px solid #ffffff42;border-radius:11px;text-decoration:none;display:flex;align-items:center;justify-content:center;text-align:center;font:600 13px/1.3 system-ui;min-height:44px;padding:6px;cursor:pointer}
 .cmShell .makeupHero nav:last-child a{background:white;color:#114981}
 .repairDates{background:#fff3db;color:#7c430c;border-radius:14px;margin-bottom:16px}
 .repairDates summary{padding:15px;font-weight:700;cursor:pointer}
 .cmShell .cmCard .cmQuickLinks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,164px),1fr));gap:8px;margin:10px 0 4px}
 .cmShell .cmQuickLinks a{display:flex;align-items:center;justify-content:center;gap:7px;min-height:46px;box-sizing:border-box;padding:8px 10px;border:1px solid #c4dde7;border-radius:12px;background:#eef8fb;color:#113b55;text-decoration:none;font-size:14px;font-weight:700;text-align:center;line-height:1.35}
 .cmShell .cmQuickLinks a svg{flex:none;color:#087578}
 .cmShell .cmQuickLinks a:hover{background:#dcf1f4;border-color:#087578}
 .cmShell .cmQuickLinks a:focus-visible{outline:3px solid #087578;outline-offset:2px}
 .cmShell .cmCard>.cmDelete{align-self:flex-end;min-height:44px}
 .cmShell .cmRange,.cmShell .cmWarning{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:14px;border-radius:16px;background:#eaf3ff;color:#103961}.cmRange select,.cmWarning button{padding:11px;border:1px solid #c2d7ef;border-radius:12px;background:white;color:#105ab3;font:inherit}.cmShell .cmWarning{background:#fff3dc;color:#814303}.cmShell .cmJump{display:flex;align-items:center;justify-content:center;gap:10px;position:sticky;bottom:calc(12px + env(safe-area-inset-bottom));background:#105ecb;color:white;border-radius:14px;padding:15px;z-index:5;font-weight:700;text-decoration:none;box-shadow:0 5px 18px #123e7329}#toplu-plan{scroll-margin-top:205px}.cmShell input,.cmShell select{box-sizing:border-box;min-width:0;max-width:100%}@media(max-width:600px){.cmShell .cmTabs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.cmShell .cmTabs button{grid-column:span 2;min-width:0;padding:10px 3px;font-size:12px}.cmShell .cmTabs button:nth-child(-n+2){grid-column:span 3}.cmShell .cmHeader p{display:none}.cmShell .cmHeader nav{display:grid;grid-template-columns:1fr 1fr;gap:6px}.cmShell .cmHeader nav a{font-size:13px;text-align:center}}`}</style>
 </main>;
}


