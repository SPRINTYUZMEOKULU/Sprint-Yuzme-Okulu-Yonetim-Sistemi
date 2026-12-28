"use client";
import {upcomingSession} from "@/lib/compensation-session-clock";

import Resume,{recall,remember,forget} from "@/app/components/telafi-resume";

import {compatibleMakeupGroups} from "@/lib/lesson-operations/course";
import {landTime,landNote,landLabel,validTime} from "@/lib/students/land-session";
import Family from "../ders-operasyonlari/family";
import Desk from "./desk";
import MakeupReminders from "../ders-operasyonlari/makeup-reminders";
import { Icons as SprintIcons } from "@/app/components/dashboard-icons";
import {formatDisplayDate} from "@/lib/dates/display";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import CompensationPlanEditor from "../ogrenciler/[id]/compensation-plan-editor";
import {poolClosed,filterMakeups,type ManagedMakeup,type MakeupSchedule,type MakeupGroup,type MakeupBranch} from "@/lib/students/compensation-management";
const tabs=[['reserved','Telafi bekleyenler'],['planned','Planlı'],['notifications','Mesajlar'],['completed','Tamamlanan'],['cancelled','İptal Edilen']] as const;
type Tab=typeof tabs[number][0];
type Data={actor?:string;closures?:string[];items:ManagedMakeup[];schedules:MakeupSchedule[];groups:MakeupGroup[];branches:MakeupBranch[];canDelete:boolean;truncated?:boolean};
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
 function resetSelection(){setLand("");setSelected([]);setSchedule('');setSessions({});}
 const weekdays=['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
 const [loading,setLoading]=useState(true),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [selected,setSelected]=useState<string[]>([]),[day,setDay]=useState(''),[schedule,setSchedule]=useState(''),[prepare,setPrepare]=useState(true);
 const [start,setStart]=useState(''),[end,setEnd]=useState('');
 const [land,setLand]=useState('');
 const special=schedule==='one_off';
 const [results,setResults]=useState<{id:string;name:string;ok:boolean;message:string}[]>([]);
 const lock=useRef(false);
 const load=useCallback(async()=>{setLoading(true);try{const result=await request('/api/compensation-management');setData(result);setLoaded(true);return true;}catch(error){setMessage(error instanceof Error?error.message:'Telafiler alınamadı.');return false;}finally{setLoading(false);}},[]);

 const [source,setSource]=useState(''); 
 const [screen,setScreen]=useState('ozet');
 const [preview,setPreview]=useState(false);
 useEffect(()=>{setPreview(false)},[selected,day,start,end,land,schedule,sessions,prepare,tab,data]);
 function change(key:string){
  if(busy)return;
  setScreen(key);setPreview(false);
  if(window.location.hash!=='#'+key){
    const url=new URL(window.location.href);
    url.hash=key;
    url.searchParams.delete('liste');
    window.history.pushState(null,'',url.href);
  }
  window.scrollTo(0,0);
 }
 function list(t:Tab,d='',g:string[]|null=null,view='ogrenciler'){
  setTab(t);setSource(d);setBranch('');setProgramDay('');setGroupIds(g);setQuery('');resetSelection();setDay('');setResults([]);change(view)
 }
 useEffect(()=>{
  function sync(){
   const hash=window.location.hash.slice(1);
   if(hash==="ogrenci-listesi")return;const screen=['ozet','ogrenciler','planla','mesajlar','hatirlatmalar','toplu-plan'].includes(hash)?hash:new URLSearchParams(window.location.search).has('gruplar')?'planla':'ozet';
   setScreen(screen==='toplu-plan'?'planla':screen);
  }
  sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)
 },[]);
 useEffect(()=>{
   const params=new URLSearchParams(window.location.search);
   const restoreTab=tabs.find(([key])=>key===params.get('liste'));
   if(restoreTab&&location.hash==='#ogrenciler'&&!params.has('gruplar'))setTab(restoreTab[0]);
   const date=params.get('iptal')||'', branchId=params.get('sube')||'', ids=params.get('gruplar');
   if(ids===null && date && /^\d{4}-\d{2}-\d{2}$/.test(date)){
     setSource(date);setBranch(branchId);
   }
   if(ids!==null){
     const parsed=new Date(date+'T12:00:00Z');
     const valid=!!branchId&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(parsed.valueOf())&&parsed.toISOString().slice(0,10)===date;
     setGroupIds(valid?ids.split(',').filter(Boolean):[]);
     if(valid){setBranch(branchId);setSource(date);setProgramDay(String(parsed.getUTCDay()));}
     else setMessage('Operasyon seçimi eksik. Şube, grup ve iptal tarihini yeniden seçin.');
   }
   void load();
 },[load]);
 useEffect(()=>{
   if(!loaded||screen!=='ogrenciler'||location.hash!=='#ogrenciler')return;
   const url=new URL(location.href);
   if(url.searchParams.has('gruplar')||url.searchParams.get('liste')===tab)return;
   url.searchParams.set('liste',tab);
   window.history.replaceState(null,'',url.href);
 },[loaded,screen,tab]);
 const moving=tab==='planned',bulk=moving||tab==='reserved';
 const origin=(r:ManagedMakeup)=>r.lesson_date||(r as ManagedMakeup & {source_date?:string}).source_date||'';
 const dates=Array.from(new Set(data.items.filter(r=>r.status===tab).map(origin).filter(Boolean))).sort().reverse();
 const branchNameFor=(groupId:string)=>data.branches.find(b=>b.id===data.groups.find(g=>g.id===groupId)?.branch_id)?.name;
 const closed=(s:MakeupSchedule,date:string)=>data.closures?.includes(date+'|'+s.id)||poolClosed(branchNameFor(s.group_id),date,s.start_time,s.end_time);
 const clashes=data.items.filter(r=>r.status==='planned'&&r.lesson_date&&data.schedules.some(s=>s.id===r.target_schedule_id&&closed(s,r.lesson_date||'')));
 const clashDates=Array.from(new Set(clashes.map(origin))).sort().reverse();
 const available=useMemo(()=>data.groups.filter(g=>
   (!branch||g.branch_id===branch)&&(!programDay||data.schedules.some(s=>
    !s.makeup_date&&s.group_id===g.id&&s.weekday!=null&&Number(s.weekday)%7===Number(programDay)
   ))),[data,branch,programDay]);
 const activeIds=available.filter(g=>groupIds===null||groupIds.includes(g.id)).map(g=>g.id);
 const rows=filterMakeups(data.items,tab,query,branch,data.groups)
   .filter(item=>!source||origin(item)===source)
   .filter(item=>(!programDay&&groupIds===null)||activeIds.includes(item.target_group_id||''));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul'}).format(new Date());
 const weekday=day?new Date(day+'T12:00:00Z').getUTCDay():-1;
 const candidates=data.schedules.filter(s=>upcomingSession(day,s.start_time)&&!closed(s,day)&&!s.makeup_date&&s.weekday!=null&&Number(s.weekday)%7===weekday&&data.groups.some(g=>g.id===s.group_id&&(!branch||g.branch_id===branch)));
 const selectedRows=rows.filter(item=>item.status===tab&&selected.includes(item.id));
 const selectedGroups=Array.from(new Set(selectedRows.map(r=>r.target_group_id||'')));
 const choices=!selectedGroups.length?candidates:candidates.filter(s=>selectedGroups.length===1?compatibleMakeupGroups(data.groups.find(g=>g.id===selectedGroups[0]),data.groups.find(g=>g.id===s.group_id)):selectedGroups.includes(s.group_id));
 const separate=selectedGroups.length>1;
 const ownChoices=(id:string)=>choices.filter(s=>s.group_id===id);
 function ownSession(id:string){
   const options=ownChoices(id);
   return options.length===1?options[0].id:options.find(s=>s.id===sessions[id])?.id||'';
 }
 const byGroup=schedule==='by_group';
 const incomplete=byGroup?selectedGroups.some(id=>!ownSession(id)):
   special?moving||selectedGroups.includes(''):separate||!choices.some(s=>s.id===schedule);
 const invalidSlot=!!schedule&&!special&&!byGroup&&(separate||!choices.some(s=>s.id===schedule));
 const startFor=(id:string)=>special?start:choices.find(s=>s.id===(byGroup?ownSession(id):schedule))?.start_time.slice(0,5)||'';
 const dayKey=day&&selectedRows.length?JSON.stringify([day,selectedRows.map(r=>r.student_id)]):'';
 const [dayCheck,setDayCheck]=useState<{key:string;blocked:string[];error?:string}>({key:'',blocked:[]});
 const [retryDay,setRetryDay]=useState(0);
 useEffect(()=>{
   if(!dayKey){setDayCheck({key:'',blocked:[]});return}
   let live=true;
   const [lesson_date,students]=JSON.parse(dayKey);
   const timer=setTimeout(()=>{void request('/api/compensation-management',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'check_regular_day',lesson_date,students})})
   .then(r=>{if(live)setDayCheck({key:dayKey,blocked:r.blocked})})
   .catch(()=>{if(live)setDayCheck({key:dayKey,blocked:[],error:'Normal dersler doğrulanamadı.'})})},180);
   return()=>{live=false;clearTimeout(timer)};
 },[dayKey,retryDay]);
 const sameDay=dayKey&&dayKey===dayCheck.key?selectedRows.filter(r=>dayCheck.blocked.includes(r.student_id)):[];
 const dayProblem=!dayKey?'':dayCheck.key!==dayKey?'Normal dersler kontrol ediliyor…':dayCheck.error||(sameDay.length?sameDay.length+' öğrencinin o gün normal dersi var. Başka gün seçin veya bu öğrencileri plandan çıkarın.':'');
 const problem=!selectedRows.length?'':special&&day&&start&&!upcomingSession(day,start)?'Seçilen başlangıç saati geçti. İleri bir saat seçin.':land&&day&&validTime(land)&&!upcomingSession(day,land)?'Kara antrenmanı için ileri bir saat seçin.':land&&(!validTime(land)||selectedGroups.some(id=>startFor(id)&&land>=startFor(id)))?'Kara antrenmanı yüzmeden önce başlamalı.':new Set(selectedRows.map(r=>r.student_id)).size!==selectedRows.length?
   'Bir kursiyerin birden fazla hakkı seçildi. İptal tarihini seçin veya fazla seçimi kaldırın.':
   !moving&&day&&selectedRows.some(r=>origin(r)>=day)?'Telafi tarihi iptalden sonra olmalı.':
   special&&start&&end&&start>=end?'Bitiş saati başlangıçtan sonra olmalı.':
   special&&day&&start&&end&&selectedGroups.some(id=>poolClosed(branchNameFor(id),day,start,end))?'Bu saatte havuz kapalı. Başka bir saat seçin.':
   separate&&schedule&&!special&&!byGroup?'Birden fazla grup seçtiniz. Her grup için seans seçin.':dayProblem;
 function toggle(id:string){setSelected(ids=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);}
 async function plan(){
  if(problem||lock.current||!selectedRows.length||loading||!day||day<today||!schedule||incomplete)return;
  if(new Set(selectedRows.map(r=>r.student_id)).size!==selectedRows.length){setMessage("Her kursiyer için aynı seansa yalnızca bir hak seçin.");return;}
  if(special&&(!start||!end||start>=end)){
    setMessage('Tek seferlik telafi için geçerli saat aralığı girin.');return;
  }
  if(!window.confirm(`${selectedRows.length} kayıt için ${day} tarihine ${moving?'taşıma':'planlama'} yapılacak. ${byGroup||special?selectedGroups.length+' grup kendi seansında. ':''}Grup ve kontenjanı kontrol ettiniz mi? Devam edilsin mi?`))return;
  lock.current=true;setBusy(true);setResults([]);setMessage('Planlama sürüyor…');
  let preparedCount=0;
  const outcomes:typeof results=[];
  try{
   for(const item of selectedRows){
    try{const result=await request('/api/compensation-management',{method:moving?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:selectedRows.length>1?'group':'individual',action:moving?'reschedule':'plan_reserved',id:item.id,lesson_date:day,target_schedule_id:special?null:byGroup?ownSession(item.target_group_id||''):schedule,one_off:special?{start,end}:undefined,land:land||undefined,prepare_message:prepare})});if(result.notification)preparedCount++;outcomes.push({id:item.id,name:name(item),ok:!result.duplicate&&!result.partial,message:result.message+(result.messageWarning||'')});}
    catch(error){outcomes.push({id:item.id,name:name(item),ok:false,message:error instanceof Error?error.message:'Sonuç doğrulanamadı; yeniden denemeden önce listeyi yenileyin.'});}
    setResults([...outcomes]);
   }
   const successes=new Set(outcomes.filter(row=>row.ok).map(row=>row.id));
   setSelected(ids=>ids.filter(id=>!successes.has(id)));
   setMessage(`${successes.size} hak planlandı · ${outcomes.length-successes.size} kayıt kontrol bekliyor.${prepare?' '+preparedCount+' mesaj hazırlandı.':''}`);
   await load();
  }finally{lock.current=false;setBusy(false);}
 }
 async function remove(item:ManagedMakeup){
  if(lock.current||!window.confirm('İptal edilmiş telafi kalıcı silinecek. Bu işlem geri alınamaz. Devam edilsin mi?')||!window.confirm('Kalıcı silmeyi ikinci kez onaylıyor musunuz?'))return;
  lock.current=true;setBusy(true);
  try{const result=await request('/api/compensation-management?id='+encodeURIComponent(item.id),{method:'DELETE'});setMessage(result.message);await load();}catch(error){setMessage(error instanceof Error?error.message:'Silme tamamlanamadı.');}finally{lock.current=false;setBusy(false);}
 }
 const reserved=data.items.filter(i=>i.status==='reserved');
 const recent=Array.from(new Set(reserved.map(origin).filter(Boolean))).sort().reverse();
 const latest=recent[0]||'';
 const last=reserved.filter(r=>origin(r)===latest);
 const groupCount=(items:ManagedMakeup[])=>new Set(items.map(r=>r.target_group_id)).size;
 const personCount=(items:ManagedMakeup[])=>new Set(items.map(r=>r.student_id)).size;
 const count=(t:Tab)=>filterMakeups(data.items,t,'','',data.groups).length;
 const history='/ders-operasyonlari/gecmis';
 const summary=screen==='ozet',messages=screen==='mesajlar'||screen==='hatirlatmalar',planner=screen==='planla';
 const actor=data.actor||'';
 const cleared=useRef(false);
 const [draftReady,setDraftReady]=useState(false);
 const [draftNotice,setDraftNotice]=useState('');
 useEffect(()=>{
   if(!loaded||!actor||draftReady)return;
   setDraftReady(true);
   try{
    const d=recall(actor,'plan');
    if(!d||!['planned','reserved'].includes(d.tab)||!Array.isArray(d.selected))return;
    const u=new URL(d.href,location.origin);
    if(u.search!==location.search||(!['planla','ogrenciler'].includes(screen)&&location.hash))return;
    if(!location.hash)setScreen(u.hash==='#ogrenciler'?'ogrenciler':'planla');
    const ids=data.items.filter(i=>i.status===d.tab&&d.selected.includes(i.id)&&d.versions?.[i.id]===JSON.stringify([origin(i),i.target_group_id,i.target_schedule_id])).map(i=>i.id);
    setTab(d.tab);setSource(d.source);setProgramDay(d.programDay);setBranch(d.branch);setGroupIds(d.groupIds);
    setSelected(ids);setDay(d.day);setSchedule(d.schedule);setSessions(d.sessions);setLand(d.land||'');setStart(d.start);setEnd(d.end);setPrepare(d.prepare);
    setDraftNotice('Taslak geri yüklendi. '+ids.length+' hak seçili. '+(ids.length!==d.selected.length?'Değişen kayıtlar çıkarıldı. ':'')+'Kaydetmeden önce kontrol edin.');
   }catch{}
 },[loaded,actor,draftReady,screen,data]);
 useEffect(()=>{
   if(!draftReady||!actor||busy||loading||!bulk||!['planla','ogrenciler'].includes(screen))return;
   if(cleared.current&&!selectedRows.length&&!day)return;
   cleared.current=false;
   const href='/telafi-yonetimi'+location.search+'#'+screen;
   if(!selectedRows.length&&!day&&!branch&&!source&&!programDay&&!groupIds){
    if(recall(actor,'plan')?.href===href)forget(actor,'plan');return
   }
   const versions=Object.fromEntries(selectedRows.map(i=>[i.id,JSON.stringify([origin(i),i.target_group_id,i.target_schedule_id])]));
   if(!remember(actor,'plan',href,{versions,selected:selectedRows.map(i=>i.id),tab,source,programDay,branch,groupIds,day,schedule,sessions,start,end,land,prepare}))setDraftNotice('Tarayıcı taslağı saklayamadı.');
 },[draftReady,actor,selected,tab,source,programDay,branch,groupIds,day,schedule,sessions,start,end,land,prepare,busy,loading,data,screen,query]);
 const readyToPlan=!problem&&!busy&&!loading&&!!selectedRows.length&&!!schedule&&!incomplete&&day>=today&&(!special||!!start&&!!end&&start<end);
 return <main className="cmShell" translate="no">{message.includes("Oturumunuz")&&<a className="tfAction" href={"/login?next="+encodeURIComponent(typeof window==="undefined"?"/telafi-yonetimi":location.pathname+location.search+location.hash)}>Yeniden giriş yap ve devam et</a>}{summary&&actor&&<Resume actor={actor}/>}{!summary&&draftNotice&&<p role="status" className="tfPanel">{draftNotice}</p>}
 <Desk active={messages?'mesajlar':screen} change={key=>{if(key==='planla'&&!bulk)list('reserved','',null,'planla');else change(key)}} locked={busy}/>
 {summary&&<div className="tfHome">
 <h2>Telafi özeti</h2>
 {!loaded?<button className="tfLine" onClick={()=>void load()} disabled={loading}>{loading?'Kayıtlar yükleniyor…':'Tekrar yükle'}</button>:<>
 {latest&&<button className="tfLine tfMint" onClick={()=>list('reserved',latest)}><span>{formatDisplayDate(latest)} · Bekleyen haklar<small>{groupCount(last)} grup · {personCount(last)} öğrenci · {last.length} saklı hak</small></span></button>}
 <div className="tfMetrics"><button onClick={()=>list('reserved')}><b>{reserved.length}</b>Bekleyen hak</button><button onClick={()=>list('planned')}><b>{count('planned')}</b>Planlı</button><button onClick={()=>list('completed')}><b>{count('completed')}</b>Tamamlanan</button></div>
 <a className="tfLine" href="/ders-operasyonlari"><span>Yeni iptal oluştur<small>Şube, gün, seans ve birden fazla grup seç</small></span></a>
 <button className="tfLine" onClick={()=>list('reserved',latest,null,'planla')}><span>Bekleyen hakları planla<small>{latest?formatDisplayDate(latest)+' · '+last.length+' hak':'Tarih ve seans seç'}</small></span></button>
 {clashDates.map(d=>{const items=clashes.filter(i=>origin(i)===d);return <button key={d} className="tfLine tfGold" onClick={()=>{list('planned',d,null,'planla');setSelected(items.map(i=>i.id))}}><span>{items.length} telafinin tarihi değişmeli<small>{formatDisplayDate(d)} · İptal edilen seans</small></span></button>})}
 <button className="tfLine" onClick={()=>change('mesajlar')}><span>Bildirimleri aç<small>İptal, plan değişikliği, ilk ders ve hatırlatmalar</small></span></button>
 <a className="tfLine" href={history}><span>Geçmiş işlemler<small>İptali tekrarlamadan öğrenci listesine dön</small></span></a>
 <button className="tfLine tfBlue" onClick={()=>list('reserved',latest)}>Öğrenci listesini aç</button>
 <details className="tfPanel"><summary>Diğer tarihler ve işlemler</summary>{recent.map(d=><button key={d} onClick={()=>list('reserved',d)}>{formatDisplayDate(d)} · {reserved.filter(i=>origin(i)===d).length} hak</button>)}<button onClick={()=>list('cancelled')}>İptal edilenler · {count('cancelled')}</button><a href="/ogrenciler">Öğrenci Merkezi</a><a href="/raporlar#telafi-kontrol">Yoklama kontrolü</a><button onClick={()=>void load()}>Listeyi yenile</button></details>
 </>}</div>}
 {messages&&<div className="tfHome">
 <h2>Mesaj Merkezi</h2>
 <a className="tfLine" href="/hazir-mesajlar?tur=kara"><span>Sadece kara antrenmanı<small>Grup veya kişi seçin. Yüzme dersi oluşturulmaz.</small></span></a>
 <a className="tfLine tfMint" href={history+'?durum=ready'}><span>Gönderim sırası<small>Yalnızca açılmamış, telefonlu mesajlar</small></span></a>
 <a className="tfLine" href={history+'?durum=opened'}><span>Sohbeti kontrol edilecekler<small>Açılmış mesajlar tekrar sıraya girmez.</small></span></a>
 <a className="tfLine" href={history+'?durum=sent'}>Gönderim kayıtları</a>
 <a className="tfLine" href={history+'?durum=missing'}>Telefonu eksik olanlar</a>
 <button className="tfLine" onClick={()=>list('notifications')}><span>Plan ve tarih değişikliği<small>{loaded?count('notifications')+' plan bildirimi':'Yükleniyor…'}</small></span></button>
 <a className="tfLine" href={history+'?durum=first'}>İlk ders mesajları</a>
 <a className="tfLine" href="/ders-operasyonlari#ilk-ders">Yeni başlangıç tarihi öner</a>
 <a className="tfLine" href="/hazir-mesajlar">Şablonlar ve görseller</a>
 <div id="hatirlatmalar"><MakeupReminders/></div></div>}

  {message&&<div className="cmNotice" role="status"><span>{message}</span><button type="button" aria-label="Bildirimi kapat" onClick={()=>setMessage('')}>×</button></div>}
  {data.truncated&&<p className="cmWarning">Liste en yeni 1.000 kayıtla sınırlı olabilir. Eski kayıtlar için kursiyer dosyasını kontrol edin; sayaçlar bu listedeki kayıtları gösterir.</p>}
 {!summary&&!messages&&<><div className="tfHome"><h2>{planner?'Planlama':'Öğrenciler ve haklar'}</h2></div>
 {clashDates.filter(d=>d===source||moving&&!source).map(date=>{
    const conflicts=filterMakeups(clashes,'planned',query,branch,data.groups).filter(r=>origin(r)===date&&((!programDay&&groupIds===null)||activeIds.includes(r.target_group_id||'')));
    if(!conflicts.length)return null;
    return <aside className="cmWarning" key={date}><strong>{date.split('-').reverse().join('.')} · İptal edilen seans</strong>
      <p>{conflicts.length} planlı telafi için yeni tarih seçin. Eski saat için mesaj göndermeyin.</p><small>{Array.from(new Set(conflicts.map(r=>data.groups.find(g=>g.id===r.target_group_id)?.name))).join(' · ')}</small>
      <button type="button" disabled={busy||loading} onClick={()=>{change('planla');setSessions({});setSource(date);setTab('planned');setDay('');setSchedule('');setSelected(conflicts.map(r=>r.id));setResults([])}}>Çakışanları seç</button></aside>;
  })}
  <nav className="cmTabs" aria-label="Telafi durumları">{tabs.map(([key,label])=><button type="button" key={key} aria-current={tab===key?'page':undefined} className={tab===key?'active':''} disabled={busy} onClick={()=>{if(key!=='reserved'&&key!=='planned')change('ogrenciler');setTab(key);resetSelection();if(key==="notifications"){setQuery("");setBranch("");setGroupIds(null);setProgramDay("");}setSource('');setSchedule('');setDay('');setResults([]);}}><span>{label}</span><strong>{loaded?filterMakeups(data.items,key,'','',data.groups).length:'—'}</strong></button>)}</nav>
  <section className="cmFilters" aria-label="Telafi filtreleri"><label>Kursiyer ara<input type="search" value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);resetSelection();}} placeholder="Ad, soyad veya kursiyer numarası"/></label><label>Şube<select value={branch} disabled={busy} onChange={e=>{setBranch(e.target.value);setSource("");setGroupIds(null);setProgramDay('');setSessions({});setSelected([]);setSchedule('');}}><option value="">Tüm şubeler</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Grubun ders günü
    <select value={programDay} disabled={busy||loading} onChange={e=>{setProgramDay(e.target.value);setSource("");setGroupIds(null);resetSelection();}}>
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
        onChange={e=>{setGroupIds(e.target.checked?null:[]);resetSelection();}}/>Tümünü seç</label>
      {available.map(g=><div key={g.id} style={{display:'flex',alignItems:'center',gap:8,borderTop:'1px solid #e6edf5'}}><label className="cmCheck" style={{minHeight:44,overflowWrap:'anywhere'}}>
        <input type="checkbox" disabled={busy||loading} checked={activeIds.includes(g.id)}
          onChange={e=>{setGroupIds(e.target.checked?[...activeIds,g.id]:activeIds.filter(id=>id!==g.id));resetSelection();}}/>
        {g.name}
      </label><button type="button" disabled={busy||loading} style={{marginLeft:'auto',minHeight:44,flexShrink:0}} aria-label={'Yalnız bu grup · '+g.name} onClick={e=>{setGroupIds([g.id]);resetSelection();e.currentTarget.closest('details')?.removeAttribute('open')}}>Yalnız bu grup</button></div>)}
    </div>:<p>Bu filtreye uygun grup yok.</p>}
  </details><button type="button" disabled={busy||loading} onClick={()=>void load()}>{loading?'Yükleniyor…':'Listeyi Yenile'}</button></section>
  {bulk&&loaded&&<div className="cmRange"><label>{moving?'Plan tarihi':'İptal tarihi'} <select disabled={busy} value={source} onChange={e=>{setSource(e.target.value);resetSelection()}}><option value="">Tüm tarihler</option>{(source&&!dates.includes(source)?[source,...dates]:dates).map(d=><option key={d} value={d}>{d.split('-').reverse().join('.')}</option>)}</select></label><strong>{new Set(rows.map(r=>r.student_id)).size} kişi · {rows.length} {moving?'plan':'bekleyen hak'}</strong></div>}
  {tab==='reserved'&&loaded&&source&&!loading&&!rows.length&&<aside className="cmWarning" role="status"><strong>{formatDisplayDate(source)} · Bekleyen hak yok</strong><p>Seçilen gruplar için bu tarihte kayıtlı bekleyen hak bulunamadı. İptal işlemini tekrarlamadan önce işlem geçmişini kontrol edin. Henüz başlamayanların mesajları Ders Operasyonları ekranında ayrı hazırlanır.</p><Link href="/ders-operasyonlari/gecmis">İşlem geçmişini aç</Link></aside>}
 {bulk&&loaded&&rows.length>0&&<details className="tfPanel"><summary>Gruba göre aç · {groupCount(rows)} grup</summary>
 {Array.from(new Set(rows.map(i=>i.target_group_id))).map(id=>id&&<button key={id} disabled={busy} onClick={()=>{setGroupIds([id]);resetSelection()}}>{data.groups.find(g=>g.id===id)?.name||'Grup'} · {rows.filter(i=>i.target_group_id===id).length}</button>)}
 <button disabled={busy} onClick={()=>{setGroupIds(null);resetSelection()}}>Tüm gruplar</button></details>}
 {bulk&&!planner&&<button className="tfAction" disabled={busy} onClick={()=>change('planla')}>Seçilenleri planla · {selectedRows.length}</button>}
 {planner&&bulk&&selectedRows.length>0&&<div className="tfPanel"><button type="button" disabled={busy} onClick={()=>{resetSelection();setDay('');setStart('');setEnd('');setDraftNotice('');cleared.current=true;forget(actor,'plan');setMessage('Taslak temizlendi. Kayıtlı haklara dokunulmadı.')}}>Taslağı temizle</button><strong>{selectedRows.length} hak · {selectedGroups.length} grup</strong><small>Her öğrenci için bir hak seçin.</small><a href="#ogrenci-listesi">Seçimi düzenle</a></div>}
   {planner&&bulk&&loaded&&rows.length>0&&<section className="cmPlanner" id="toplu-plan"><div><h2>{moving?'Toplu tarih değiştir':'Toplu telafi planla'}</h2><p>Tarihi seçerek seansları görebilirsiniz. Planı önizlemek için öğrenci listesinden kişi başına bir hak seçin.</p>
 {!loading&&!rows.length&&<aside className="cmWarning" role="status">
 <strong>{data.branches.find(b=>b.id===branch)?.name||'Tüm şubeler'} · Bu filtrelerde {moving?'taşınacak plan':'bekleyen hak'} yok.</strong>
 <p>Üstteki sayılar tüm kayıtları gösterir. Grup filtresi öğrenci seçmez.</p>
 <button type="button" disabled={busy} onClick={()=>{setQuery('');setBranch('');setSource('');setProgramDay('');setGroupIds(null);resetSelection()}}>Tüm {moving?'planları':'bekleyen hakları'} göster</button>
 <p><Link href="/ders-operasyonlari/gecmis">Önceki iptalleri kontrol et</Link></p></aside>}
 {rows.length>0&&<a href="#ogrenci-listesi">Öğrenci seç ({rows.length} kayıt)</a>}
 {invalidSlot&&<p role="alert">Önceki seans bu seçime uygun değil. Yeniden seans seçin.</p>}
 {day&&!selectedRows.length&&<p role="status">{choices.length?choices.length+' normal seans var. Öğrenci seçince uygun seanslar listelenir.':'Bu tarihte başlamamış uygun seans yok. '+(moving?'Başka tarih seçin.':'Tek seferlik seans seçebilirsiniz.')}</p>}</div><div className="cmPlanFields"><label>Telafi tarihi<input type="date" min={today} value={day} disabled={busy} onChange={e=>{setDay(e.target.value);setSchedule('');setSessions({});}}/></label><label>Şube, grup ve seans<select value={invalidSlot?'':schedule} disabled={busy||!day} onChange={e=>setSchedule(e.target.value)}><option value="">{day?'Seans seçin':'Önce telafi tarihini seçin'}</option><option value="by_group">Her grubu kendi seansına planla</option>{!moving&&<option value="one_off">Her gruba aynı saatte tek seferlik seans oluştur</option>}{!separate&&choices.map(s=>{const g=data.groups.find(g=>g.id===s.group_id);return <option key={s.id} value={s.id}>{s.start_time.slice(0,5)}–{s.end_time.slice(0,5)} · {g?.name} · {data.branches.find(b=>b.id===g?.branch_id)?.name}</option>;})}</select></label>{byGroup&&<small>Öğrencinin normal dersi varsa telafi için başka bir gün seçin.</small>}{byGroup&&selectedGroups.map(id=>{
    const options=ownChoices(id);
    return <label key={id}>{data.groups.find(g=>g.id===id)?.name||'Grup bulunamadı'}
      <select disabled={busy||!options.length} value={ownSession(id)} onChange={e=>setSessions({...sessions,[id]:e.target.value})}>
        <option value="">{options.length?'Saat seçin':'Bu tarihte seans yok'}</option>
        {options.map(s=><option key={s.id} value={s.id}>{s.start_time.slice(0,5)}–{s.end_time.slice(0,5)}</option>)}
      </select>
    </label>;
  })}
  {special&&<><label>Başlangıç saati<input type="time" value={start} disabled={busy} onChange={e=>setStart(e.target.value)}/></label><label>Bitiş saati<input type="time" value={end} disabled={busy} onChange={e=>setEnd(e.target.value)}/></label></>}</div>{day&&selectedRows.length>0&&!choices.length&&!special&&<p className="cmWarning">Bu tarihte aynı şube ve programa uygun seans yok. {!moving&&'Tek seferlik telafi oluşturabilirsiniz.'}</p>}<label className="cmCheck"><input type="checkbox" checked={prepare} disabled={busy} onChange={e=>setPrepare(e.target.checked)}/>WhatsApp bilgilendirme mesajını hazırla</label>
 {selectedRows.length>0&&<div className="tfPanel"><label className="cmCheck"><input type="checkbox" disabled={busy} checked={!!land} onChange={e=>setLand(e.target.checked?'18:00':'')}/>Kara antrenmanı ekle</label>
 {land&&<><label>Tesiste buluşma saati<input type="time" value={land} disabled={busy} onChange={e=>setLand(e.target.value)}/></label><p>{landLabel(land)}</p><small>Yüzme telafisi mevcut telafi hakkını kullanır. Kara antrenmanı ders hakkından düşmez ve ayrı yoklama oluşturmaz.</small></>}</div>}{problem&&<p className="cmWarning" role="alert">{problem}</p>}
 {dayKey&&dayCheck.key===dayKey&&dayCheck.error&&<button type="button" onClick={()=>{setDayCheck({key:'',blocked:[]});setRetryDay(x=>x+1)}}>Tekrar kontrol et</button>}
 {!!sameDay.length&&<div className="tfPanel"><details><summary>Normal dersi olanları gör ({sameDay.length})</summary>{sameDay.map(r=><p key={r.id}>{name(r)}</p>)}</details>
 <button type="button" disabled={busy} onClick={()=>setSelected(ids=>ids.filter(id=>!sameDay.some(r=>r.id===id)))}>Yalnızca seçimden çıkar ({sameDay.length})</button><small>Bekleyen haklar korunur.</small></div>}<div className="cmPlanActions"><span>{selectedGroups.length} grup · {selectedRows.length} hak seçildi</span><button type="button" disabled={!!problem||busy||loading||!selectedRows.length||!schedule||incomplete||day<today||(special&&(!start||!end||start>=end))} onClick={()=>setPreview(true)}>{busy?'Planlanıyor…':'Planı önizle'}</button></div><small>Mesajlar kendiliğinden gönderilmez. Planlama sonrası içerikleri kontrol ederek WhatsApp üzerinden gönderebilirsiniz.</small>{byGroup&&selectedGroups.some(id=>!ownChoices(id).length)&&<p className="cmWarning">{selectedGroups.filter(id=>!ownChoices(id).length).length} grupta uygun seans yok. Başka bir tarih veya saat seçin.</p>}
 {preview&&readyToPlan&&<div className="tfPanel"><h3>Plan önizlemesi · {formatDisplayDate(day)}</h3>{land&&<p><b>{land} · Kara antrenmanı</b> · Tesiste buluşma<br/>Yüzme seansları aşağıda gösteriliyor.</p>}<p>{selectedRows.length} mevcut hak · Yeni hak eklenmez</p><small>İptal edilen dersler · {Array.from(new Set(selectedRows.map(i=>formatDisplayDate(origin(i))))).join(', ')} · {prepare?'Mesaj taslağı hazırlanacak':'Mesaj hazırlanmayacak'}</small>{selectedGroups.map(id=>{const slot=choices.find(s=>s.id===(byGroup?ownSession(id):schedule));return <p key={id}>{data.groups.find(g=>g.id===id)?.name} → {special?start+'–'+end:(data.groups.find(g=>g.id===slot?.group_id)?.name||'')+' '+slot?.start_time.slice(0,5)+'–'+slot?.end_time.slice(0,5)}<small>{selectedRows.filter(i=>i.target_group_id===id).map(name).join(', ')}</small></p>})}<button type="button" onClick={()=>setPreview(false)}>Düzenle</button><button type="button" onClick={()=>{setPreview(false);void plan()}}>{moving?'Seçilenleri taşı':'Seçilen hakları planla'}</button></div>}</section>}
  {results.length>0&&<section className="cmResults" aria-label="Planlama sonuçları"><h2>Planlama sonuçları</h2>{results.map(row=><p key={row.id} className={row.ok?'success':'failure'}><strong>{row.name}</strong> · {row.message}</p>)}</section>}
  {tab==='notifications'&&<Family disabled={busy||loading} refresh={()=>void load()} rows={rows.filter(i=>i.notification?.status==='prepared'&&!clashes.includes(i)&&i.status==='planned'&&upcomingSession(i.lesson_date,data.schedules.find(s=>s.id===i.target_schedule_id)?.start_time)).map(i=>({studentId:i.student_id,plan:i.id,name:name(i),recipient:i.notification!.recipient,message:i.notification!.body,log:i.notification!.id}))}/>}
  <section id="ogrenci-listesi" className="cmList" aria-busy={loading||busy}>
   {loading&&!loaded?<p className="cmEmpty">Telafiler yükleniyor…</p>:!loaded?<p className="cmEmpty">Liste alınamadı. Listeyi Yenile ile tekrar deneyin.</p>:<>
    {bulk&&rows.length>0&&<label className="cmCheck cmSelectAll"><input type="checkbox" disabled={busy||loading} checked={rows.every(row=>selected.includes(row.id))} onChange={e=>setSelected(ids=>e.target.checked?[...new Set([...ids,...rows.map(row=>row.id)])]:ids.filter(id=>!rows.some(row=>row.id===id)))}/>Görünen hakları seç ({rows.length})</label>}
    {rows.length?rows.map(item=>{const group=data.groups.find(g=>g.id===item.target_group_id);const session=data.schedules.find(s=>s.id===item.target_schedule_id);const branchName=data.branches.find(b=>b.id===group?.branch_id)?.name;
    const locationLabel = branchName && group?.name?.startsWith(branchName+' · ') ? group.name : [branchName,group?.name].filter(Boolean).join(' · ');
    return <article className="compensationCard cmCard"  key={item.id}>
     <div className="cmCardHead"><div>{bulk&&item.status===tab&&<label className="cmCheck"><input type="checkbox" aria-label={name(item)+' telafi hakkını seç'} disabled={busy||loading} checked={selected.includes(item.id)} onChange={()=>toggle(item.id)}/>{moving?'Planı seç':String(data.items.filter(r=>r.status==='reserved'&&r.student_id===item.student_id).length)+' toplam bekleyen hak · Bu iptal '+(origin(item).split('-').reverse().join('.')||'Tarih yok')}</label>}<small>{item.student?.student_number||'Kursiyer'}</small><h2><Link href={`/ogrenciler/${item.student_id}?tab=lessons#ders-hareketleri`}>{name(item)}</Link> <span className="sprintAge">{(item.student as {ageText?:string}|null)?.ageText || "Yaş belirtilmedi"}</span></h2><p><SprintIcons.calendar width={19} height={19} aria-hidden="true" /> {item.lesson_date?formatDisplayDate(new Date(item.lesson_date+'T12:00:00')):'Henüz tarih belirlenmedi'}{session?` · ${session.start_time.slice(0,5)}–${session.end_time.slice(0,5)}`:''}</p>{locationLabel && <p className="cmMuted"><SprintIcons.branch width={19} height={19} aria-hidden="true" /> {locationLabel}</p>}</div><span className={'compensationStatus '+item.status}>{tabs.find(([key])=>key===item.status)?.[1]||item.status}</span></div>
<details key={tab} open={tab==='notifications'}><summary>Dosya, yoklama ve işlemler</summary>     <nav aria-label={name(item)+" için hızlı erişim"} className="cmQuickLinks"><a href={`/ogrenciler/${item.student_id}?tab=lessons#ders-hareketleri`}><SprintIcons.note width={19} height={19} aria-hidden="true" /> Kursiyer Dosyası</a>
      {item.lesson_date && item.target_schedule_id && (item.status==='planned'||item.status==='completed') && <a href={`/yoklama?date=${item.lesson_date}&scheduleId=${item.target_schedule_id}`}><SprintIcons.calendar width={19} height={19} aria-hidden="true"/> Seans Yoklaması</a>}
      <a href={`/odemeler?student=${item.student_id}`}><SprintIcons.wallet width={19} height={19} aria-hidden="true"/> Ödeme Merkezi</a></nav>
     {item.status==='planned'&&landTime(item.note,item.lesson_date,item.target_schedule_id)&&<p className="tfPanel">{landLabel(landTime(item.note,item.lesson_date,item.target_schedule_id))}</p>}
 {item.note&&<details className="compensationSource"><summary>Kaynak ders ve açıklama</summary><p>{landNote(item.note,"","","")}</p></details>}
     {item.status==='planned' && item.lesson_date && item.lesson_date<today && <p className="cmWarning">Plan tarihi geçti. Yeni tarih vermeden önce yoklamayı kontrol edin.</p>}
     {clashes.includes(item)&&<p className="cmWarning">Seans iptal edildi. Mesaj hazırlamadan önce tarihi değiştirin.</p>}
     {item.status!=='reserved'&&<CompensationPlanEditor key={item.id+':'+(clashes.includes(item)?'closed':item.notification?.id||'none')} studentId={item.student_id} id={item.id} date={item.lesson_date||''} sessionStart={data.schedules.find(s=>s.id===item.target_schedule_id)?.start_time} status={item.status} notification={clashes.includes(item)?null:item.notification} canPrepare={!clashes.includes(item)&&item.canPrepare} schedules={data.schedules} groups={data.groups} branches={data.branches} onChanged={()=>void load()}/>}
     {item.status==='cancelled'&&data.canDelete&&<button type="button" className="cmDelete" disabled={busy||loading} onClick={()=>void remove(item)}>Kalıcı Sil</button>}

</details>    </article>;}):<div className="cmEmpty">{tab==='notifications'?'Bu filtrelerle mesaj bulunamadı.':planner&&bulk?'Bu filtrelere uygun kayıt yok. Filtreleri kontrol edin veya Operasyon üzerinden ders iptalini inceleyin.':'Bu filtrelerle telafi bulunamadı.'} {(branch||query||programDay||groupIds!==null||source)&&<button type="button" disabled={busy||loading} onClick={()=>{setQuery('');setBranch('');setSource('');setProgramDay('');setGroupIds(null);resetSelection()}}>{tab==='notifications'?'Tüm mesajları göster':'Filtreleri temizle'}</button>}</div>}
   </>}
  </section>
 {planner&&bulk&&selectedRows.length>0&&<a href="#toplu-plan" className="cmJump"><SprintIcons.calendar width={20} height={20}/> {selectedRows.length} seçili · {moving?'Tarihi değiştir':'Toplu planla'}</a>}{!planner&&bulk&&selectedRows.length>0&&<button className="cmJump" onClick={()=>change('planla')}>{selectedRows.length} seçili · Planla</button>}</>}
 <style>{`
 .cmShell .cmCard .cmQuickLinks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,164px),1fr));gap:8px;margin:10px 0 4px}
 .cmShell .cmQuickLinks a{display:flex;align-items:center;justify-content:center;gap:7px;min-height:46px;box-sizing:border-box;padding:8px 10px;border:1px solid #c4dde7;border-radius:12px;background:#eef8fb;color:#113b55;text-decoration:none;font-size:14px;font-weight:700;text-align:center;line-height:1.35}
 .cmShell .cmQuickLinks a svg{flex:none;color:#087578}
 .cmShell .cmQuickLinks a:hover{background:#dcf1f4;border-color:#087578}
 .cmShell .cmQuickLinks a:focus-visible{outline:3px solid #087578;outline-offset:2px}
 .cmShell .cmCard>.cmDelete{align-self:flex-end;min-height:44px}
 .cmShell .cmRange,.cmShell .cmWarning{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:14px;border-radius:16px;background:#eaf3ff;color:#103961}.cmRange select,.cmWarning button{padding:11px;border:1px solid #c2d7ef;border-radius:12px;background:white;color:#105ab3;font:inherit}.cmShell .cmWarning{background:#fff3dc;color:#814303}.cmShell .cmJump{display:flex;align-items:center;justify-content:center;gap:10px;position:sticky;bottom:calc(12px + env(safe-area-inset-bottom));background:#105ecb;color:white;border-radius:14px;padding:15px;z-index:5;font-weight:700;text-decoration:none;box-shadow:0 5px 18px #123e7329}#toplu-plan{scroll-margin-top:205px}.cmShell input,.cmShell select{box-sizing:border-box;min-width:0;max-width:100%}@media(max-width:600px){.cmShell .cmTabs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.cmShell .cmTabs button{grid-column:span 2;min-width:0;padding:10px 3px;font-size:12px}.cmShell .cmTabs button:nth-child(-n+2){grid-column:span 3}.cmShell .cmHeader p{display:none}.cmShell .cmHeader nav{display:grid;grid-template-columns:1fr 1fr;gap:6px}.cmShell .cmHeader nav a{font-size:13px;text-align:center}}`}</style>
 </main>;
}
