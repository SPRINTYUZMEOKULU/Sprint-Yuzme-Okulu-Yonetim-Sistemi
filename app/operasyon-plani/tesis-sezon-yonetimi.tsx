"use client";
import { formatDisplayDate } from "@/lib/dates/display";


import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { closeFacility, startFacility, shortBreak } from "./tesis-sezon-actions";

export type FacilityOption={people?:number;plans?:number;id:string;name:string};
export type GroupOption={id:string;branch_id:string;name:string};
export type PauseOption={id:string;branch_id:string;closure_date:string;estimated_open_date?:string|null;affected?:number};

export default function TesisSezonYonetimi({branches,groups,pauses=[],initialBranchId=""}:{
  branches:FacilityOption[]; groups:GroupOption[]; pauses?:PauseOption[]; initialBranchId?:string;
}){
 const router=useRouter();
 const [mode,setMode]=useState<"close"|"start"|"transfer">("close");
 const [source,setSource]=useState(initialBranchId); const [target,setTarget]=useState("");
 const [pending,setPending]=useState(false); const [result,setResult]=useState("");
 const [closure,setClosure]=useState("");
 const [opening,setOpening]=useState("");
 const invalidOpening=!!closure && !!opening && opening<=closure;
 const openingError="Tahmini açılış tarihi kapanıştan sonra olmalıdır.";
 function clearDraft(){
   setClosure(""); setOpening(""); setTarget(""); setResult("");
 }
 function chooseBranch(value:string){
   if(!pending && value!==source){resetPlan();clearDraft();setFirst("");setResume("");setReason("Kısa süreli havuz kapanışı");setSource(value);}
 }
 function chooseMode(value:typeof mode){
   if(!pending && value!==mode){clearDraft();setMode(value);}
 }
 const [first,setFirst]=useState("");
 const [resume,setResume]=useState("");
 const [reason,setReason]=useState("Kısa süreli havuz kapanışı");
 const [problem,setProblem]=useState("");
 const [plan,setPlan]=useState<null|{token:string;applied:boolean;sessions:number;items:{name:string;enrollment:string;old:string;end:string;next:string;count:number;renewal?:boolean;previous?:string}[]}>(null);
 function resetPlan(){setPlan(null);setProblem("")}
 const display=(d:string)=>d.split("-").reverse().join(".");
 function prepareNotice(){
  if(!plan||!current||pending)return;
  const day=(s:string)=>new Intl.DateTimeFormat("tr-TR",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric",weekday:"long"}).format(new Date(s+"T12:00:00Z"));
  const last=new Date(Date.parse(resume+"T12:00:00Z")-86400000).toISOString().slice(0,10);
  const interval=last===first?day(first)+" günü":day(first)+" ile "+day(last)+" arasında (her iki gün dahil)";
  const body=["*SPRİNT YÜZME OKULU*","_"+current.name+" · "+reason.trim()+"_","","Değerli Velilerimiz ve Kursiyerlerimiz,","","Şubemizde "+interval+" yüzme eğitimi yapılmayacaktır.","","Eğitimlerimiz "+day(resume)+" gününden itibaren mevcut ders programına göre devam edecektir.","","*Yapılmayan dersler ders hakkınızdan düşülmeyecektir.* Bir sonraki dersiniz, açılıştan itibaren kendi grubunuzun ilk ders günüdür.","","*SPRİNT YÜZME OKULU Yönetimi*"].join("\n");
  try{
    const id=crypto.randomUUID();
    sessionStorage.setItem("sprint-break:"+source,JSON.stringify({id,body,created:Date.now()}));
    window.location.assign("/hazir-mesajlar?duyuru="+encodeURIComponent(source)+"#kapanis-"+id);
  }catch{setProblem("Duyuru aktarılamadı. Tarayıcı depolama iznini kontrol edin.")}
 }
 async function runBreak(apply:boolean){
  if(!source||pending||!first||resume<=first||!reason.trim())return;
  if(apply&&(!plan||plan.applied||!window.confirm(current?.name+" · "+display(first)+" itibarıyla "+plan.sessions+" grup seansı kapatılacak. Açılış "+display(resume)+". "+plan.items.length+" paket güncellenecek. Mesaj gönderilmeyecek. Onaylıyor musunuz?")))return;
  setPending(true);setProblem("");
  try{
   const res=await shortBreak(source,first,resume,reason,apply?plan!.token:null);
   setPlan(res.plan);setProblem(res.error);
   if(res.plan?.applied)router.refresh();
  }catch{setPlan(null);setProblem("Sonuç alınamadı. Tekrar denemeden önce günlük programı kontrol edin.")}
  finally{setPending(false)}
 }
 const activePause=pauses.find(p=>p.branch_id===source);
 const branchGroups=useMemo(()=>groups.filter(g=>g.branch_id===(mode==="transfer"?target:source)),[groups,mode,source,target]);
 const current=branches.find(b=>b.id===source);
 async function submit(fd:FormData){
 if(!current||pending)return;
 if(mode==="close"){
 if(!closure||invalidOpening)return;
 if(!current.plans||!window.confirm(current.name+" · "+current.plans+" aktif plan START verilene kadar duracak. Tahmini açılış otomatik başlatmaz. Mesaj gönderilmez. Sezon kapatılsın mı?"))return;
 fd.set("confirm_branch",source);fd.set("plan_count",String(current.plans));
 }else if(!window.confirm(current.name+" için tüm kapanış kayıtları seçilen tek hedef gruba alınacak. Devam edilsin mi?"))return;
 setPending(true);setResult("");try{const r=mode==="close"?await closeFacility(fd):await startFacility(fd);setResult(`${current.name} · ${r.affected} plan güncellendi. Mesaj gönderilmedi.`);router.refresh();}catch(e:any){setResult(e?.message||"İşlem tamamlanamadı.");}finally{setPending(false)}}
 return <section className="facilityOps">
  <div style={{padding:18,display:"grid",gap:12,color:"#113764"}}>
   <strong style={{fontSize:19}}>Kısa Süreli Kapanış</strong>
   <label>Şube seçin<select style={{display:"block",width:"100%",minHeight:46,borderRadius:12,marginTop:6}} value={source} disabled={pending} onChange={e=>chooseBranch(e.target.value)}><option value="">Şube seçiniz</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   {current&&<><strong>{current.people} aktif kursiyer · {current.plans} aktif paket</strong>
   <div className="facilityForm breakForm" style={{padding:0}}>
    <label className="breakDate">İlk kapalı gün<span className="dateBox"><span aria-hidden="true">{first?display(first):"GG.AA.YYYY"}</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg><input type="date" lang="tr" aria-label="İlk kapalı gün"  disabled={pending} value={first} onClick={e=>{try{e.currentTarget.showPicker?.()}catch{ /* native mobile picker */ }}} onChange={e=>{resetPlan();setFirst(e.target.value)}}/></span></label>
    <label className="breakDate">Yeniden açılış günü<span className="dateBox"><span aria-hidden="true">{resume?display(resume):"GG.AA.YYYY"}</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg><input type="date" lang="tr" aria-label="Yeniden açılış günü" min={first} disabled={pending} value={resume} onClick={e=>{try{e.currentTarget.showPicker?.()}catch{ /* native mobile picker */ }}} onChange={e=>{resetPlan();setResume(e.target.value)}}/></span></label>
    <label className="wide">Kapanış nedeni<input disabled={pending} maxLength={160} value={reason} onChange={e=>{resetPlan();setReason(e.target.value)}}/></label>
    <small className="wide">Açılış günü dersler devam eder. Kapalı günlerde hak düşmez. Bekleyen telafi oluşturulmaz. START gerekmez.</small>
    {resume&&first&&resume<=first&&<small className="wide warning">Açılış kapanıştan sonra olmalı.</small>}
    {!plan&&<button type="button" className="wide facilityPrimary" disabled={pending||!first||resume<=first||!reason.trim()||!!activePause} onClick={()=>runBreak(false)}>{pending?"Kontrol ediliyor…":"Kapanışı önizle"}</button>}
   </div>
   {problem&&<div className="warning" role="alert">{problem}</div>}
   {plan&&<>
    <strong role="status">{plan.applied?"Kapanış kaydedildi · Mesaj gönderilmedi":"Önizleme · Henüz kaydedilmedi"}</strong>
    <span className="breakSummary">{plan.items.reduce((sum,x)=>sum+x.count,0)} ders hakkı · {plan.sessions} grup seansı · {plan.items.filter(x=>!x.renewal).length} paket · {plan.items.filter(x=>x.renewal).length} yenileme</span>
    <div className="breakList">
     {plan.items.map(x=>{
      const msg="Değerli velimiz / kursiyerimiz, "+current.name+" şubemizde "+reason+" nedeniyle "+display(first)+" tarihinden itibaren eğitimlere ara veriyoruz. Şubemiz "+display(resume)+" tarihinde açılacaktır. "+x.name+" için "+(x.renewal?"yenilenen paketin başlangıcı ":"ilk planlanan ders ")+display(x.next)+", paket bitişi "+display(x.end)+". Kapalı günlerde ders hakkı düşülmeyecektir. SPRİNT Yüzme Okulu";
      return <div key={x.enrollment} className="breakRow">
       <strong>{x.name}</strong> · {x.renewal?"Yenileme":x.count+" ders korunuyor"}<br/>
       {x.previous?"Başlangıç "+display(x.previous)+" → ":"İlk ders "}{display(x.next)}<br/>
       Bitiş {display(x.old)} → {display(x.end)}
       {plan.applied&&<details><summary>Kişisel mesaj</summary><textarea readOnly rows={6} style={{width:"100%"}} value={msg} onFocus={e=>e.target.select()}/></details>}
      </div>})}
    </div>
    {!plan.applied&&<button type="button" disabled={pending} className="facilityPrimary" onClick={()=>runBreak(true)}>{pending?"Kaydediliyor…":"Kapanışı uygula"}</button>}
   </>}
   {plan?<button type="button" className="facilityPrimary" style={{background:"#eff6ff",color:"#104e9c",border:"1px solid #c6daf6"}} disabled={pending} onClick={prepareNotice}>Kapanış duyurusunu hazırla</button>:<a style={{padding:14,background:"#095abb",color:"white",borderRadius:12,textAlign:"center",textDecoration:"none"}} href={"/hazir-mesajlar?duyuru="+encodeURIComponent(source)}>Şubeye mesaj hazırla</a>}</>}
   <small>Duyuru hazırlamak kapanışı kaydetmez ve mesaj göndermez. Kapanışı uyguladıysanız aynı seansları tekrar iptal etmeyin.</small>
   <a href={"/operasyon-plani?kapsam=gruplar&sube="+encodeURIComponent(source)}>Gün ve seans seç →</a>
   <a href={"/telafi-yonetimi?sube="+encodeURIComponent(source)}>Telafi Merkezi →</a>
  </div>
  <details open={!!activePause}><summary style={{padding:18,background:"#fff3e6",color:"#843813",cursor:"pointer",fontWeight:750}}>Uzun süreli sezon kapanışı ve START ({pauses.length} kapalı)</summary>
  <div className="facilityOpsHead"><div><span>TESİS & SEZON YÖNETİMİ</span><h2>Havuz kapanışlarını ve yeniden başlangıçları tek yerden yönetin</h2><p>Kapanışta kalan ders hakları dondurulur. START verildiğinde haklar gerçek ders günlerine göre yeniden planlanır.</p></div><div className="facilityStatus">DERS HAKKI KORUMALI</div></div>
  {pauses.length>0&&<div className="pauseList">{pauses.map(p=><div className="pauseCard" key={p.id}><b>● KAPALI · START BEKLİYOR</b><span>{branches.find(b=>b.id===p.branch_id)?.name||"Tesis"}</span><small>Kapanış: {formatDisplayDate(p.closure_date)}{p.estimated_open_date?` · Tahmini açılış: ${formatDisplayDate(p.estimated_open_date)}`:""}{typeof p.affected==="number"?` · ${p.affected} kursiyer`:""}</small></div>)}</div>}
  <div className="facilityModes"><button type="button" className={mode==="close"?"active danger":""} disabled={pending} onClick={()=>chooseMode("close")}>● Tesis / Sezonu Kapat</button><button type="button" className={mode==="start"?"active start":""} disabled={pending} onClick={()=>chooseMode("start")}>▶ START Ver</button><button type="button" className={mode==="transfer"?"active transfer":""} disabled={pending} onClick={()=>chooseMode("transfer")}>↗ Aktar + START Ver</button></div>
  {mode==="close"&&current&&<p style={{padding:15}}>{current.name} · {current.plans} aktif paket duracak. Kısa tatil için kullanmayın.</p>}
  <form key={JSON.stringify([source,mode])} action={submit} className="facilityForm">
   <label>{mode==="transfer"?"Kaynak havuz / şube":"Havuz / şube"}<select name="branch_id" required value={source} disabled={pending} onChange={e=>chooseBranch(e.target.value)}><option value="">Seçiniz</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   {mode==="close"?<><label>Kapanış tarihi<input type="date" name="closure_date" required value={closure} onChange={e=>setClosure(e.target.value)}/></label><label>Tahmini açılış <small>(opsiyonel)</small><input type="date" name="estimated_open_date" value={opening} onChange={e=>setOpening(e.target.value)} aria-invalid={invalidOpening} aria-describedby={invalidOpening?"opening-error":undefined}/></label>
   {invalidOpening&&<div className="wide warning" role="alert" id="opening-error">{openingError}</div>}<label className="wide">Yönetici notu<input name="note" placeholder="Bakım, sezon arası, tesis kararı..."/></label></>:<><input type="hidden" name="pause_id" value={activePause?.id||""}/>{mode==="transfer"&&<label>Hedef havuz / şube<select name="target_branch_id" required value={target} onChange={e=>setTarget(e.target.value)}><option value="">Seçiniz</option>{branches.filter(b=>b.id!==source).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>} {mode==="start"&&<input type="hidden" name="target_branch_id" value={source}/>}<label>Hedef grup<select key={target} name="target_group_id" required defaultValue=""><option value="" disabled>Grup seçiniz</option>{branchGroups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label>Gerçek START tarihi<input type="date" key={target} name="start_date" min={activePause?.closure_date} required/></label>{source&&!activePause&&<div className="warning">Bu tesis için aktif kapanış kaydı bulunamadı.</div>}</>}
   <button className="facilityPrimary" disabled={pending||(mode==="close"&&(!closure||invalidOpening||!current?.plans||!!activePause))||(mode!=="close"&&!activePause)}>{pending?"İşlem yapılıyor…":mode==="close"?"Kapanışı Onayla":mode==="start"?"START Ver":"Aktar + START Ver"}</button>
  </form>{result&&<div className="result">{result}</div>}
  <div className="facilityInfo"><strong>Otomatik koruma:</strong> Kapanış anındaki kullanılan ve kalan ders sayısı sabitlenir. Kapalı dönemde hak tüketilmez. START işleminde kalan hak hedef grubun gerçek ders günlerine göre yeniden hesaplanır; Aktar + START aynı işlemi yeni havuz ve grup üzerinde tek adımda yapar.</div>
  </details>
  <style jsx>{`
 .facilityOps .facilityForm label,.facilityOps .facilityForm input,.facilityOps .facilityForm select{box-sizing:border-box;min-width:0;max-width:100%}
.facilityOps{margin:18px 0 24px;border:1px solid #d8e6f7;border-radius:22px;background:#fff;box-shadow:0 14px 35px rgba(16,48,88,.08);overflow:hidden}.facilityOpsHead{display:flex;justify-content:space-between;gap:18px;padding:22px;background:linear-gradient(135deg,#082a58,#0d6bca);color:#fff}.facilityOpsHead span{font-size:10px;font-weight:950;letter-spacing:.13em;color:#91c9ff}.facilityOpsHead h2{font-size:20px;margin:6px 0}.facilityOpsHead p{max-width:720px;margin:0;color:#dcecff;font-size:12px;line-height:1.55}.facilityStatus{align-self:flex-start;white-space:nowrap;padding:8px 10px;border:1px solid rgba(255,255,255,.25);border-radius:999px;background:rgba(255,255,255,.12);font-size:10px;font-weight:900}.pauseList{display:grid;gap:8px;padding:14px 18px 0}.pauseCard{display:grid;gap:3px;padding:12px 14px;border:1px solid #ffd7d9;border-radius:13px;background:#fff7f7}.pauseCard b{font-size:10px;color:#b42e38}.pauseCard span{font-weight:900;color:#263b59}.pauseCard small{color:#6d7b8e}.facilityModes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:16px 18px 0}.facilityModes button{min-height:45px;border:1px solid #d9e3ef;border-radius:12px;background:#f8fafd;color:#344765;font-weight:900}.facilityModes .active{border-color:#1769e8;background:#edf5ff;color:#1769e8}.facilityModes .danger{border-color:#dc5b62;background:#fff4f4;color:#b72f39}.facilityModes .start{border-color:#29976a;background:#f0fbf6;color:#19744e}.facilityForm{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:18px}.facilityForm label{font-size:12px;font-weight:850;color:#42536f}.facilityForm small{font-weight:600;color:#7b8798}.facilityForm select,.facilityForm input{display:block;width:100%;box-sizing:border-box;margin-top:7px;min-height:46px;padding:10px 12px;border:1px solid #d8e2ef;border-radius:12px;background:#fbfcff;color:#13233f;font:inherit}.wide{grid-column:span 2}.facilityPrimary{align-self:end;min-height:46px;border:0;border-radius:12px;background:#1769e8;color:#fff;font-weight:900}.facilityPrimary:disabled{opacity:.5}.warning,.result{padding:12px;border-radius:12px;font-size:12px}.warning{background:#fff6e8;color:#8a5a11}.result{margin:0 18px 14px;background:#eef8f3;color:#1d704d;font-weight:800}.facilityInfo{margin:0 18px 18px;padding:13px 14px;border:1px solid #d6e7fd;border-radius:13px;background:#f2f7ff;color:#53647d;font-size:12px;line-height:1.55}.facilityInfo strong{color:#17375f}.facilityForm.breakForm{grid-template-columns:repeat(2,minmax(0,1fr))}.breakForm .wide{grid-column:1/-1}.dateBox{position:relative;display:flex;align-items:center;justify-content:space-between;padding:0 12px;min-height:46px;margin-top:7px;color:#163966;font-size:15px;border:1px solid #d8e2ef;border-radius:12px;background:#fbfcff}.facilityForm .dateBox input{position:absolute;top:0;left:0;bottom:0;right:0;margin:0;height:100%;opacity:0;cursor:pointer}.dateBox:focus-within{outline:2px solid #1769e8}.facilityForm .dateBox input:focus-visible{opacity:1}.breakList{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr));max-height:330px;overflow-y:auto;gap:8px;align-content:start}.breakRow{padding:10px 12px;border:1px solid #dbe6f2;border-radius:12px;font-size:14px;line-height:1.55;overflow-wrap:anywhere;min-width:0}.breakSummary{background:#eef6ff;color:#134a8e;padding:10px 12px;border-radius:10px;font-size:14px;font-weight:700}@media(max-width:520px){.facilityForm.breakForm{grid-template-columns:minmax(0,1fr)}.facilityForm input{font-size:16px}.breakList{max-height:280px}.breakRow{font-size:13px}}@media(max-width:720px){.facilityOpsHead{flex-direction:column}.facilityModes,.facilityForm{grid-template-columns:1fr}.wide{grid-column:auto}.facilityOpsHead h2{font-size:18px}}`}</style>
 </section>;
}
