import FinanceShell from "@/app/fatura-merkezi/finance-shell";
import { progress, stamp } from "./progress";
import { preparePaidRequest, renewExpiredForm } from "./paid-request";
import RecipientInfo from "@/app/fatura-merkezi/guvenli/recipient-info";
import {recipientFields} from "@/app/fatura-merkezi/guvenli/recipient-fields";
import Link from "next/link";
import RequestSelection from "./request-selection";
import ClearPeriod from "./clear";
import { requireProfile } from "@/lib/auth/profile";
import { paymentGaps, paymentForms, matchesForm, matchesContact } from "./data";
import "./forms.css";

export const dynamic = "force-dynamic";

export default async function Forms({searchParams}:{searchParams:Promise<{kontrol?:string;arsiv?:string;durum?:string;q?:string;sube?:string}>}) {
  const {durum: filter = "", q = "", sube = ""} = await searchParams;
  const profile = await requireProfile(["owner","admin","accounting"]);
  const archive=(await searchParams).arsiv==="1";
  const forms = paymentForms(archive);
  const [rows,gaps] = await Promise.all([forms,archive ? [] : paymentGaps(forms)]);
  const branches = new Map([...rows,...gaps].filter(r=>r.branchId && r.branch).map(r=>[r.branchId,r.branch] as const));
  const matching=gaps.filter(g=>matchesContact(g,q,sube));
  const unlinked=filter===""||filter==="eksik"?matching:[];
  const scoped = rows.filter(r=>matchesContact(r,q,sube));
  const params = (durum: string) => new URLSearchParams({q,sube,durum,arsiv:archive?"1":"0"}).toString();
  const complete = scoped.filter(row => row.complete).length;
  const now=Date.now();
  const groups = [
    ["gonderim","Gönderim bekliyor",scoped.filter(r=>progress(r,now).share && !r.sentAt && !r.form_opened_at)],
    ["acildi","Form açıldı",scoped.filter(r=>!!r.form_opened_at && !r.complete)],
    ["yanit","Yanıt bekliyor",scoped.filter(r=>progress(r,now).share && (r.sentAt || r.form_opened_at))],
    ["yakinda","Son 24 saat",scoped.filter(r=>progress(r,now).endingSoon)],
    ["sure","Süresi doldu",scoped.filter(r=>!r.complete && progress(r,now).expired && !progress(r,now).issued)],
    ["kontrol","Tahsilat kontrolü",scoped.filter(r=>r.mismatch)],
    ["makbuz","Makbuz kontrolü",scoped.filter(r=>r.complete && r.paid && !r.mismatch && !r.manual && (!r.approval || r.approval==="not_sent") && !r.provider_document_id && r.document_status==="not_created" && r.status==="payment_received" && !r.document_number)]
  ] as const;
  const queue = [
    ["makbuz","Kesim incelemesi",groups.find(g=>g[0]==="makbuz")![2]],
    ["alici","Alıcı formu eksik",scoped.filter(r=>r.paid && !r.complete && r.status==="payment_received" && !r.manual && !r.provider_document_id && !r.document_number && !r.approval && r.document_status==="not_created")],
    ["eslestir","Tahsilat eşleştir",scoped.filter(r=>r.complete && !r.payment_id && r.status==="waiting_payment" && !r.manual && !r.provider_document_id && !r.document_number && !r.approval && r.document_status==="not_created")],
  ] as const;
  const current = queue.find(([key])=>key===filter);
  const visible = current?.[2] ?? groups.find(g=>g[0]===filter)?.[2] ?? scoped.filter(row => matchesForm(row.complete,filter));
  return <main className="sprint-forms">
    <FinanceShell active="secure" title={current?"Canlı e-SMM kesimi":"Güvenli Ödeme"}/>
    {current ? <section className="cut-panel">
      <div className="cut-head"><h2>{archive?"Arşiv · ":""}Kesim adımları</h2><Link prefetch={false} href={"/fatura-merkezi/guvenli?"+params("")}>Tüm talepler</Link></div>
      <p>Ödeme ve alıcı bilgileri eşleşince tahsilatı açın. Belge türünü doğrulayın ve yönetici ön onayını kaydedin. Son adımda <strong>Canlı e-SMM kes</strong> düğmesi açılır.</p>
      <div className="cut-options">{queue.map(([key,title,list])=>
        <Link prefetch={false} key={key} aria-current={key===filter?"page":undefined} href={"/fatura-merkezi/guvenli?"+params(key)}><span>{title}</span><b>{list.length}</b></Link>)}</div>
      {filter==="makbuz" && !visible.length && <p role="status">{q||sube?"Arama ve şube seçiminize uygun kesim kaydı yok.": "Bu dönemde kesim incelemesine uygun kayıt yok."} {queue[1][2].length>0 && "Ödenen kayıtlar için “Alıcı formu eksik” listesini açın."} {queue[2][2].length>0 && "Formu tamamlananlar için “Tahsilat eşleştir” listesini açın."}</p>}
      {filter==="alici" && <p>Ödeme alınmış. Sadece belge bilgilerini isteyin. Yeniden ödeme istemeyin.</p>}
      {filter==="eslestir" && <p>Alıcı formu tamamlanmış. Banka kaydını doğruladıktan sonra ilgili tahsilatı eşleştirin.</p>}
      <div className="cut-head"><Link prefetch={false} href="/fatura-merkezi/banka#excel">Banka Excel’i yükle</Link><Link prefetch={false} href={"/fatura-merkezi/guvenli?"+new URLSearchParams({arsiv:archive?"0":"1",q,sube,durum:filter})}>{archive?"Güncel döneme dön":"Arşivi aç"}</Link></div>
    </section> : <>
    <div className="bill-tools"><Link prefetch={false} className="bill-link" href={"/fatura-merkezi/guvenli?"+params("makbuz")}>Kesim incelemesi · {queue[0][2].length}</Link>
    <Link prefetch={false} href={"/fatura-merkezi/guvenli?"+new URLSearchParams({arsiv:archive?"0":"1",q,sube,durum:filter})}>{archive?"Güncel döneme dön":"Geçmiş talepleri göster"}</Link></div>
    <p className="bill-scope">{archive?"Arşiv":"Güncel liste"} · {scoped.length} ödeme formu{matching.length>0 && <> ve bağlantı bekleyen {matching.length} kayıt</>}. Sayaçlar arama ve şube seçimine göre değişir. Kesim listesinde formu ve tahsilatı tamamlanan kayıtlar kontrol edilir.</p>
    <div className="form-counts">{[["","Tümü",scoped.length+matching.length],["eksik","Form bekliyor",scoped.length+matching.length-complete],["tam","Form tamam",complete]].map(([value,label,count])=><Link prefetch={false} key={value} aria-current={filter===value?"page":undefined} href={"/fatura-merkezi/guvenli?"+params(String(value))}>{label}<strong>{count}</strong></Link>)}</div>
    </>}
    <details className="bill-filters" open={!current && !!filter}><summary>İşlem durumuna göre filtrele</summary>
      <div className="cut-options" role="group" aria-label="Takip durumu">
      {groups.map(([value,label,list])=><Link prefetch={false} key={value} href={"/fatura-merkezi/guvenli?"+params(value)} aria-current={filter===value?"page":undefined}><span>{label}</span><b>{list.length}</b></Link>)}
      </div></details>
    {filter==="acildi" && <p>Form açılışı kaydedildi. WhatsApp teslimatı ayrıca doğrulanmalıdır.</p>}
    <form className="form-search" action="/fatura-merkezi/guvenli">
      <input type="hidden" name="arsiv" value={archive?"1":"0"}/><input type="hidden" name="durum" value={filter}/>
      <input type="search" aria-label="Kursiyer veya veli ara" placeholder="Kursiyer veya veli ara" name="q" defaultValue={q}/>
      <select name="sube" aria-label="Şube" defaultValue={sube}><option value="">Tüm şubeler</option>{Array.from(branches).sort((a,b)=>a[1].localeCompare(b[1],"tr")).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <button type="submit">Ara</button>{(q || sube) && <Link prefetch={false} href={"/fatura-merkezi/guvenli?arsiv="+(archive?"1":"0")+"&durum="+encodeURIComponent(filter)}>Aramayı sıfırla</Link>}
    </form>
    {!current && <div className="form-tools"><Link prefetch={false} className="form-send" href="/ogrenciler">Bağlantı için kursiyer seç</Link>{!archive && !groups.some(g=>g[0]===filter) && <details><summary>Excel’e aktar</summary><a href={"/fatura-merkezi/guvenli/excel?"+params(filter)}>Filtrelenen kayıtlar</a><a href="/fatura-merkezi/guvenli/excel">Tüm kayıtlar</a></details>}{!archive && ["owner","admin"].includes(profile.role) && <ClearPeriod/>}</div>}
    {(await searchParams).kontrol==="1" && <p role="alert">Yeni form açılmadı. Mevcut talebi ve tahsilat durumunu kontrol edin.</p>}
    <section className="tracking" hidden={!visible.length && (!!unlinked.length || filter==="makbuz")}><h2>{current?.[1]||"Güvenli ödeme talepleri"}</h2>{!visible.length && <p>{q || sube || filter ? "Bu filtrelere uygun talep bulunamadı." : "Bu listede güncel talep bulunmuyor."}</p>}
    <RequestSelection key={params(filter)} rows={visible.map(row=>({id:row.id, studentId:!archive && progress(row,now).share?row.student_id:null, name:row.name}))}>{visible.map(row=>{
      const state=progress(row,now);
      const steps=[
        ["Bağlantı",row.mismatch?"Kontrol gerekli":state.expired?"Süre doldu · "+stamp(row.expires_at):state.share?"Son geçerlilik · "+stamp(row.expires_at):"Oluşturuldu · "+stamp(row.created_at),true],
        ["Gönderim",row.sentAt?"Personel onayı · "+stamp(row.sentAt)+" · Teslimat doğrulanmadı":"Gönderim kaydı yok",!!row.sentAt],
        ["Form açılışı",row.form_opened_at?stamp(row.form_opened_at):"Açılış kaydı yok",!!row.form_opened_at],
        ["Belge bilgileri",row.complete?(row.recipient_entry_source?"Yönetici girişi · ":"Onaylandı · ")+stamp(row.customer_completed_at):row.customer_completed_at?"Bilgileri kontrol edin":"Onaylı yanıt yok",row.complete],
        ["Makbuz",state.issued?row.document_number||"Belge kayıtlı":row.manual?"Manuel kayıt var":row.approval?"Ön onay kayıtlı":"SprintOS’ta kesim kaydı yok",state.issued]
      ] as const;
      const next=state.issued?-1:row.complete?4:row.form_opened_at?3:row.sentAt?2:1;
      return <article className="flow wide" key={row.id}>
      <div><div className="who"><b>{row.name}</b></div><div className="meta">{row.guardian && <>Veli · {row.guardian}<br/></>}{row.branch}</div>
      <div className={"money"+(row.paid?" paid":"")}><b>{row.paid?"✓ Ödeme alındı":row.payment_id?"Ödemeyi kontrol edin":"Ödeme eşleşmedi"}</b>
      <span>{row.expected_amount!=null && <>{Number(row.expected_amount).toLocaleString("tr-TR")} TL · </>}{row.payment_method==="eft"?"EFT":row.payment_method==="cash"?"Nakit":row.payment_method==="bank_transfer"?"Havale":"Yöntemi kontrol edin"}</span>
      {row.paymentDate && <span>{stamp(row.paymentDate)}</span>}</div>
      <div className={state.issued?"money paid":"todo"}><b>{state.label}</b>{state.note}</div></div>
      <ol aria-label="Belge adımları">{steps.map(([title,info,done],i)=><li key={title} className={done?"done":i===next?"next":""}><i aria-hidden="true">{done?"✓":i+1}</i><div><b>{title}</b><small>{info}</small></div></li>)}</ol>
      {state.expired && row.enrollment_id && ["owner","admin"].includes(profile.role) && progress({...row,expires_at:new Date(now+60000).toISOString()},now).share && <form action={renewExpiredForm}>
        <input type="hidden" name="requestId" value={row.id}/><input type="hidden" name="archive" value={archive?"1":"0"}/>
        <button className="form-send" type="submit">Bağlantıyı yenile · {row.paid?30:7} gün</button>
      </form>}
      {state.endingSoon && <p role="note" style={{background:"#fff4c5",color:"#754600",border:"1px solid #edcc68",borderRadius:10,padding:"10px 12px",fontWeight:600}}>Son 24 saat · {stamp(row.expires_at)} tarihinde sona eriyor.</p>}
      <div className="actions"><Link prefetch={false} className={row.complete && (row.paid||filter==="eslestir")?"primary":""} href={"/odeme-bilgileri/belgeler?requestId="+row.id}>{filter==="eslestir"?"Tahsilatı incele":filter==="makbuz"?"Kesim adımlarını aç":row.complete && row.paid && !state.issued && !row.manual?"Makbuzu incele":"Talebi incele"}</Link>{!archive && state.share && <Link prefetch={false} className="primary" href={"/odeme-bilgileri?studentId="+row.student_id+"&requestId="+row.id}>{row.sentAt||row.form_opened_at?"Bağlantıyı incele":row.paid?"Belge bilgisi iste":"Bağlantıyı paylaş"}</Link>}
      {filter==="alici" && !archive && !row.mismatch && !row.customer_completed_at && !row.customer_consent_at && ["owner","admin"].includes(profile.role) &&
        <Link prefetch={false} href={"/odeme-bilgileri/belgeler?requestId="+row.id+"&giris=elle#elle"}>Elle gir</Link>}
      </div>
      {(row.complete||row.customer_completed_at||row.recipient_name||row.address) && <RecipientInfo fields={recipientFields(row)}/>}</article>;
    })}</RequestSelection></section>
    {unlinked.length>0 && <section className="tracking"><h2>Bağlantı ve eşleştirme bekleyenler · {unlinked.length}</h2><div className="gap-list">
      {unlinked.map(p=><article className="flow" key={p.id}><div><div className="who"><b>{p.name}</b></div>
        <small>{p.guardian && "Veli · "+p.guardian} {p.branch}</small>
        <div className={p.amount===null?"money":"money paid"}>{new Date(p.date).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"})} · {p.amount===null?"IBAN mesaj kaydı":(p.method==="eft"?"EFT":"Havale")+" · "+p.amount.toLocaleString("tr-TR")+" TL · Ödeme alındı"}</div>
        <small>{p.amount===null?"Teslimat doğrulanmadı.":p.iban?"IBAN mesaj kaydı var. Tekrar ödeme istemeyin.":"Tekrar ödeme istemeyin."}</small></div>
        <div className="todo"><b>{p.hasForm?"Eşleştirme gerekli":"Bağlantı hazırlanmadı"}</b>{p.hasForm?"Mevcut formu inceleyin.":p.amount===null?"Ödeme durumunu doğrulayın.":"Yalnızca belge bilgilerini isteyin."}</div><div className="actions">
        {p.amount===null?<Link prefetch={false} href={"/odeme-bilgileri?studentId="+p.student}>Güvenli bağlantı hazırla</Link>:<>
          <Link prefetch={false} href={"/odeme-bilgileri/belgeler?studentId="+p.student}>Eşleşmeyi incele</Link>
          {!p.hasForm && ["owner","admin"].includes(profile.role) && <form action={preparePaidRequest}>
            <input type="hidden" name="paymentId" value={p.id}/><input type="hidden" name="studentId" value={p.student}/>
            <button className="paid-request" type="submit">Belge formu oluştur</button></form>}</>}
      </div></article>)}</div></section>}
    <footer><Link prefetch={false} href="/fatura-merkezi?tab=overview">Genel bakış</Link> · <Link prefetch={false} href="/fatura-merkezi?tab=issued">Gönderilen belgeler</Link></footer>
  </main>;
}
