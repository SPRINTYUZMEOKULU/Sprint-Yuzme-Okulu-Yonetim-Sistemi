"use client";
import {useEffect,useRef,useState} from "react";
import {normalizeAssistantText as norm} from "@/lib/assistant/commands";
import {registrationReview,deskNavigation} from "@/lib/assistant/commands";
import {assistantRegistrations} from "./operations";
import {insightCommand} from "@/lib/assistant/insights";
import {getAssistantInsight} from "./insight-actions";
import {askAssistant} from "./actions";
import {voiceReport,voiceStudent} from "./voice-student";
import CommandPanel from "./command-panel";
import {assistantCommand} from "@/lib/assistant/commands";
import type {ComponentProps} from "react";
import AttendancePanel from "./attendance-panel";
import {createPortal} from "react-dom";
import Link from "next/link";

const numbers=["sifir","bir","iki","uc","dort","bes","alti","yedi","sekiz","dokuz"];
function parse(raw:string){
 const s:string=norm(raw).replace(/\bsaat (\d{1,2})\s+00\b/g,"saat $1:00").replace(/\bsaat (\d{1,2})[’']?(?:deki|daki|teki|taki|de|da|te|ta)\b/g,"saat $1").replace(/[.!?]+$/,"").trim();
 const m=s.match(/^(.+?)\s+(?:(\d+|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz)\s+)?(?:ders(?:lik)?\s+)?telafi\s+(?:ekle|ekleyelim|eklesin|tanimla)(?:\s+(?:neden|gerekce|sebep)\s+(.+))?$/);
 const q=s.match(/^(.+?)\s+(?:ders hak\w*|kalan ders\w*|kac dersi|ders sayisi)(?:\s+.*)?$/);
 if(m||q){
  const stem=(m?.[1]||q?.[1]||"").replace(/\s+icin$/,"").replace(/['’](?:nin|nun|in|un|ya|ye|a|e)$/,"").trim();
  return {kind:m?"makeup":"rights",stem,count:m?.[2]?(/^\d+$/.test(m[2])?Number(m[2]):numbers.indexOf(m[2])):1,reason:m?.[3]||""};
 }
 if(/\b(gelenler|geldi|geldiler|yoklama\w*|katildi)\b/.test(s)&&!/\b(gelmedi\w*|gelmeyen\w*|katilmadi\w*|dun|yarin|degil|haric)\b/.test(s)){
  const text=s.replace(/\bsaat\s+(on|yirmi)(?:\s+(bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz))?\b/g,(_,t,u)=>"saat "+((t==="on"?10:20)+(u?numbers.indexOf(u):0)))
    .replace(/\bsaat\s+([01]?\d|2[0-3])(?:\s+(30|15|45|bucuk))?(?![\d:.])/g,(_,hour,min)=>hour+":"+(min==="bucuk"?"30":min||"00"))
    .replace(/\b(?:bugunku|grub\w*|gelenler|gelen|olarak|isaretle\w*|yoklamada|geldi|geldiler|katildi|bugun)\b/g," ").replace(/^\s*[:,]\s*/,"").replace(/\s+/g," ").trim();
  return {kind:"attendance",text:text+" geldi"};
 }
 return null;
}
type Peer={id:string;full_name:string;role:string};
type Preview={text:string;people:Peer[];until:number};
function listIntent(s:string){
 const ends=/\b(?:kayit\w*|kayd\w*|kayip|paket\w*|donem\w*|ders hak\w*|uyeli\w*|kurs\w*)\b/.test(s)&&/\b(?:bit(?:en|iyor|ecek|ti)|sona er|dol(?:an|uyor|acak)|tukenen)/.test(s);
 const start=/\b(?:baslayacak|baslayan|basliyor|ilk ders)/.test(s);
 if(/\bon\s*kay(?:it|d)/.test(s)||!ends&&!start)return null;
 if(/\b(?:gonderme\w*|yollama\w*|iletme\w*|paylasma\w*|vazgec\w*|iptal\w*|sil\w*|haric|disinda|degil|yenile\b|ekle\b|kaydet\b)/.test(s))return "stop";
 if(/\b(?:dun\w*|yarin\w*|gecen|gelecek|hafta\w*|aylik|bu ay|pazartesi|sali|carsamba|persembe|cuma\w*|pazar|ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik|meltem\w*|muratpasa\w*|lara\w*|konyaalti\w*|sube\w*|grup\w*|sadece|yalniz\w*|cocuk\w*|yetiskin\w*|takim\w*|havuz\w*|yenileme\w*|[0-9]+)\b/.test(s)||start&&ends)return "scope";
 if(!/\bbugun\w*/.test(s))return null;
 return ends?"ending":"starting";
}
function matchPeers(people:Peer[],s:string){
 const head=s.match(/\b([a-z]+(?: +[a-z]+)?) +(?:hoca|bey|hanim)\w*/)?.[1];
 const tokens=(" "+s.replace(/[^a-z]+/g," ")+" ");
 const matches=people.filter(p=>{
  const name=norm(p.full_name||"").trim();
  const first=name.split(" ")[0];
  return first&& (head?head.split(" ").at(-1)===first||head===name:tokens.includes(" "+first+" ")||tokens.includes(" "+first+"ye ")||tokens.includes(" "+first+"a ")||tokens.includes(" "+first+"e "));
 });
 return matches;
}
type Hit=Awaited<ReturnType<typeof voiceStudent>>[number];
export default function VoiceDesk({manage,reports,home}:{home?:boolean;manage:boolean;reports?:boolean}){
 const [preview,showPreview]=useState<Preview>(),[recipient,selectPeer]=useState("");
 async function dailyList(kind:"ending"|"starting"){
  if(kind==="ending")return voiceReport("ending","");
  const r=await getAssistantInsight("starting");
  if("error" in r)return {text:r.error,rows:[]};
  return {text:"Bugün ilk dersine başlayacak "+r.rows.length+" öğrenci var.",rows:r.rows.map(row=>({label:[row.name,row.branch,row.time].filter(Boolean).join(" · "),href:"/ogrenciler/"+row.id}))};
 }
 async function prepare(result:Awaited<ReturnType<typeof voiceReport>>,phrase:string,id:number){
  const date=new Date().toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"});
  const title=result.text.startsWith("Bugün ilk")?"İlk dersine başlayacaklar":"Bugün bitişi planlanan dönemler";
  const text=[date+" · "+title+" ("+result.rows.length+")",...result.rows.map((row,i)=>(i+1)+". "+row.label.split(" · ")[0])].join("\n");
  if(text.length>2000){setTip("Liste mesaj sınırını aşıyor. Eksik liste göndermedim.");return}
  const res=await fetch("/api/ekip",{cache:"no-store"});
  if(!res.ok)throw Error();
  const people:Peer[]=(await res.json()).contacts;
  if(seq.current!==id)return;
  const matches=matchPeers(people,phrase);
  if(!people.length){setTip("Erişilebilir ekip üyesi bulunamadı.");return}
  selectPeer(matches.length===1?matches[0].id:"");
  showPreview({text,people:matches.length?matches:people,until:Date.now()+120000});
  setTip(matches.length===1?"Alıcıyı ve listeyi kontrol edin.":matches.length?"Birden fazla eşleşme var. Alıcıyı seçin.":"Alıcıyı doğrulayamadım. Ekipten seçin.");
 }
 async function deliver(){
  if(lock.current||!preview||!preview.people.some(p=>p.id===recipient))return;
  if(Date.now()>=preview.until){showPreview(undefined);setTip("Önizlemenin süresi doldu. Listeyi tekrar isteyin.");return}
  const id=seq.current;
  const message=preview.text,person=preview.people.find(p=>p.id===recipient);lock.current=true;setBusy(true);showPreview(undefined);
  try{
   const res=await fetch("/api/ekip",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"send",peer:recipient,text:message})});
   if(!res.ok||!(await res.json()).ok)throw Error();
   if(seq.current===id)setAnswer({text:"Kurum içi mesaj kaydedildi. Alıcı "+person?.full_name,rows:[{label:"Görüşmeyi aç",href:"/ekip?peer="+encodeURIComponent(recipient)}]});
   if(seq.current===id)setTip("");
  }catch{if(seq.current===id)setTip("Gönderim doğrulanamadı. Tekrar denemeden önce Ekip kutusunu kontrol edin.")}
  finally{lock.current=false;setBusy(false)}
 }
 const [card,setCard]=useState<ComponentProps<typeof CommandPanel>["command"]>();
 const recent=useRef<{list?:"ending"|"starting";until:number;rows:{label:string;href:string}[]}|null>(null);
 const [answer,setAnswer]=useState<Awaited<ReturnType<typeof voiceReport>>>();
 const [raw,setRaw]=useState(""),[tip,setTip]=useState(""),[busy,setBusy]=useState(false),[listening,setListening]=useState(false);
 const [hits,setHits]=useState<Hit[]>([]),[selected,pick]=useState<Hit>(),[session,setSession]=useState("");
 const [makeup,setMakeup]=useState(false),[count,setCount]=useState(1),[reason,setReason]=useState(""),[done,setDone]=useState(false);
 const mic=useRef<any>(null),seq=useRef(0),lock=useRef(false);
 function stop(){const r=mic.current;mic.current=null;r?.abort();setListening(false);window.speechSynthesis?.cancel()}
 useEffect(()=>()=>{seq.current++;mic.current?.abort();mic.current=null;window.speechSynthesis?.cancel()},[]);
 function clear(){setCard(undefined);showPreview(undefined);selectPeer("");setSent("");setAnswer(undefined);seq.current++;setTip("");setSession("");setHits([]);pick(undefined);setDone(false);setMakeup(false);window.speechSynthesis?.cancel()}
 function speak(text:string){if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){setTip("Sesli okuma desteklenmiyor.");return;}window.speechSynthesis.cancel();const msg=new SpeechSynthesisUtterance(text);msg.lang="tr-TR";window.speechSynthesis.speak(msg)}
 function choose(h:Hit,read:boolean){pick(h);if(read)speak(h.text)}
 async function run(input:string,voice=false){
  if(lock.current)return;
  clear();setSent(input);if(feed.current)feed.current.scrollTop=0;const id=seq.current;setRaw(input);
  const phrase=norm(input).trim().replace(/[.!?]+$/,"").replace(/\s+/g," ");
  const previous=recent.current;
  recent.current=null;
  const ordinal=phrase.match(/^(?:listeden )?(ilk|birinci|ikinci|ucuncu|dorduncu|besinci|altinci|yedinci|sekizinci|[0-9]+)(?:sini|sunu|yi|yu|ini|unu|i|u|[.]| numara)?(?: ac| goster| sec| sil| kaydi ac)?$/);
  if(ordinal&&!previous?.list){
    const key=ordinal[1];
    const n=key==="ilk"?1:Number(key)||["","birinci","ikinci","ucuncu","dorduncu","besinci","altinci","yedinci","sekizinci"].indexOf(key);
    if(!previous||previous.until<=Date.now()){
      setTip("Güncel bir seçim listesi yok. Ön kayıtları tekrar listeleyin.");return;
    }
    const row=previous.rows[n-1];
    if(!row){
      recent.current=previous;
      setAnswer({text:"Bu sıra numarası listede yok. Aşağıdaki başvurulardan birini seçin.",rows:previous.rows});return;
    }
    setAnswer({text:"Seçilen ön kayıt aşağıda. Bilgileri kontrol etmek için başvuruyu açın. Hiçbir kayıt değiştirilmedi.",rows:[row]});return;
  }
  const review=registrationReview(input);

  const share=/\b(?:gonder|yolla|ilet|paylas|at\b|atar\b)/.test(phrase);
  const follow=previous?.list&&previous.until>Date.now()&&share&&/\b(?:bunu|listeyi|bunlari|hocaya|hoca|hanim|bey)\b/.test(phrase)&&!/\b(?:bugun\w*|kayit\w*|kayd\w*|paket\w*|ders\w*|basla\w*|odeme\w*|on kayit|yoklama\w*)\b/.test(phrase);
  const intent=listIntent(follow?phrase+(previous?.list==="ending"?" bugun kaydi bitenler":" bugun baslayacaklar"):phrase);
  if(!intent&&share&&!review&&/\b(?:liste\w*|biten\w*|baslayacak\w*)\b/.test(phrase)){setTip("Hangi listeyi paylaşalım? Örneğin “Kezban Hoca’ya bugün kaydı bitenleri gönder” veya “Bugün başlayacakları ekibe ilet” yazın.");return}
  if(intent==="stop"){setTip("İşlem yapılmadı. Listeyi görmek için “Bugün kimlerin kaydı bitiyor?” diye sorun.");return}
  if(intent==="scope"){
   setAnswer({text:"Bu filtreleri birlikte doğrulayamıyorum. Tüm şubelerin listesini göndermedim. Tarih ve grubu merkezden kontrol edebilirsiniz.",rows:[{label:"Kayıt yenilemeleri",href:"/kayit-yenilemeleri"},{label:"Başlayacak kursiyerler",href:"/baslayacak-kursiyerler"}]});return
  }
  if(intent==="ending"||intent==="starting"&&share){
   if(!reports){setTip("Bu listeyi görüntüleme yetkiniz yok.");return}
   setBusy(true);
   try{
    const result=await dailyList(intent);
    if(seq.current!==id)return;
    const note=/\bkayip\b/.test(phrase)?"“Kayıp bitenler” ifadesini “kaydı bitenler” olarak yorumladım. ":"";
    setAnswer({...result,text:note+result.text});
    if(!share&&result.rows.length)recent.current={list:intent,until:Date.now()+120000,rows:[]};
    if(share&&result.rows.length){
     if(/\b(?:whatsapp\w*|sms|veli\w*|mail\w*)/.test(phrase)){setTip("Bu listede yalnızca kurum içi paylaşım açık. Mesaj gönderilmedi.");return}
     await prepare(result,phrase,id);
    }
   }catch{if(seq.current===id)setTip("Liste veya ekip bilgisi alınamadı. Mesaj gönderilmedi.")}
   finally{setBusy(false)}
   return
  }
  if(!review&&!share&&/\b(?:hazirla\w*|yaz\b|olustur\w*|taslak\w*)/.test(phrase)&&/mesaj|antrenman plan|gelisim rapor/.test(phrase)){
   setBusy(true);
   try{
    const mode=/mesaj/.test(phrase)?"message":/gelisim rapor/.test(phrase)?"progress":"training";
    const draft=await askAssistant(mode,input,"");
    if(seq.current===id)setAnswer({text:draft.text,rows:[]});
   }catch{if(seq.current===id)setTip("Taslak hazırlanamadı. Lütfen tekrar deneyin.")}
   finally{setBusy(false)}
   return
  }
  const renew=phrase.match(/^(.+?)(?:['’](?:nin|nun|in|un)| icin)? (?:kaydi(?:ni)?|kayit|paketi(?:ni)?) (?:yenile|yenileyelim|yeniler misin|yenilemeyi baslat)$/);
  if(renew&&!review){
   if(!manage){setTip("Öğrenci işlemi için yetkiniz yok.");return}
   setBusy(true);
   try{
    const found=await voiceStudent(renew[1]);
    if(seq.current!==id)return;
    setAnswer({text:found.length?"Yenilemek istediğiniz öğrenciyi seçin. Yeni dönemi ve ücreti kontrol edip onaylayabilirsiniz.":"Aktif öğrenci bulunamadı. Adı ve soyadıyla tekrar deneyin.",rows:found.map(h=>({label:h.label+" · Kayıt yenile",href:"/ogrenciler/"+encodeURIComponent(h.id)+"?renewal=1"}))});
   }catch{if(seq.current===id)setTip("Öğrenci bilgileri alınamadı.")}
   finally{setBusy(false)}
   return;
  }
  if(!review&&!intent&&!/\b(?:sil\w*|iptal\w*|vazgec\w*|degil|kaydetme\w*|isleme\w*|gonderme\w*|yollama\w*|dondurma\w*|yapma\w*|nasil|nerede)\b/.test(phrase)
     && /\b(?:hatirlat|bildirim kur|hatirlatma (?:ekle|kur|kaydet|olustur)|not\w* (?:al|ekle|kaydet)|dondur|odeme\w*.*(?:isle|kaydet|alindi)|(?:isle|kaydet).*odeme|geleme\w*|katilama\w*|(?:whatsapp|mesaj)\w* (?:gonder|yolla))\b/.test(phrase)){
   const command=assistantCommand(input);
   if(command.kind!=="attendance"&&command.kind!=="guide"&&command.kind!=="registrations"){
    if(!manage){setTip("İşlem yetkiniz yok.");return}
    setCard({...command,kind:command.kind});
    setTip("Bilgileri kontrol edin. Henüz kayıt veya gönderim yapılmadı.");return
   }
  }
  const navigation=deskNavigation(input);
  if(review?.otherDay){
   setAnswer({text:"Bu tarih için otomatik filtre uygulamadım. Başvuru tarihini listeden kontrol edin. Hiçbir kayıt değiştirilmedi.",rows:[{label:review.name,href:review.href}]});return;
  }
  if(review){
   setBusy(true);
   try{
    const result=await assistantRegistrations(review.today);
    if(seq.current!==id)return;
    if("error" in result){setTip(result.error||"Ön kayıtlar yüklenemedi.");return}
    const list=result.registrations||[];
    const note=review.closure?"Hiçbir kayıt değiştirilmedi. Doğru başvuruyu açıp kapatma talebini yönetici onayına gönderebilirsiniz. ":"";
    const trial=review.trial?"Deneme kaydını kesin olarak ayırt edemiyorum. ":"";
    const rows=list.map((r:{id:string;first_name?:string|null;last_name?:string|null;created_at?:string|null},i:number)=>({label:(i+1)+". "+[r.first_name,r.last_name].filter(Boolean).join(" ")+(r.created_at?" · "+new Date(r.created_at).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"short",timeStyle:"short"}):""),
       href:"/on-kayitlar?student="+encodeURIComponent(r.id)+"#pre-registration-center"}));
    if(rows.length)recent.current={until:Date.now()+120000,rows};
    setAnswer({text:note+trial+review.name+(rows.length?" · En yeni "+rows.length+" başvuru. Sıra numarasıyla seçebilirsiniz.":" · Kayıt bulunamadı"),
      rows:[...rows,{label:review.name+" ›",href:review.href}]});
   }catch{if(seq.current===id)setTip("Ön kayıtlar yüklenemedi. Lütfen tekrar deneyin.")}
   finally{setBusy(false)}
   return;
  }
  if(navigation){
   setAnswer({text:"İlgili ekranı açarak devam edebilirsiniz. Henüz işlem yapılmadı.",rows:[{label:navigation.name+" ›",href:navigation.href}]});return;
  }
  if(/\b(?:dun\w*|yarin\w*|gecen|onceki|gelecek|onumuzdeki)\b/.test(phrase)&&/\byoklama\w*\b/.test(phrase)){
   setAnswer({text:"Bu özet yalnızca bugünü kapsıyor. İstediğiniz tarihi yoklama geçmişinden seçebilirsiniz.",rows:[{label:"Yoklama geçmişi",href:"/yoklama/gecmis"}]});return;
  }
  const report=intent==="starting"?"starting":insightCommand(input);
  if(report && !/\b(?:dun|yarin|gecen|onceki|gelecek|onumuzdeki|bu ay|bu yil)\b/.test(phrase)
    && (report==="starting" || report==="ended"&&!/bugun/.test(phrase) || /bu hafta|haftalik/.test(phrase))){
   setBusy(true);
   try{
    const result=await getAssistantInsight(report);
    if(seq.current!==id)return;
    if("error" in result){setTip(result.error);return}
    const title={starting:"Bugün ilk dersine başlayacaklar",ended:"Ders hakkı bitenler",received:"Bu hafta alınan ödemeler",due:"Bu hafta vadesi gelen ödemeler"}[report];
    if(report==="starting"&&result.rows.length)recent.current={list:"starting",until:Date.now()+120000,rows:[]};
    const names=result.rows.slice(0,6).map(row=>row.name).join(", ");
    setAnswer({text:title+" · "+result.rows.length+" kayıt"+(names?" — "+names+(result.rows.length>6?"…":""):""),rows:[{label:"Listeyi aç ›",href:result.href}]});
   }catch{if(seq.current===id)setTip("Liste yüklenemedi.")}
   finally{setBusy(false)}
   return;
  }
  const pay=phrase.match(/^(?:bana )?(.+?)\s+(?:ne kadar borclu|ne kadar odeme yapti|kalan borcu ne kadar|ne kadar borcu var)(?:\s+.*)?$/)||phrase.match(/^(.+?)\s+(?:odeme\w*|borc\w*|ne kadar odedi|ne kadar borcu)(?:\s+.*)?$/);
  const search=phrase.match(/^(?:bana )?(.+?)\s+(?:isimli |adli )?(?:ogrenciyi|kursiyeri)\s+(?:bulabilir|gosterebilir|arar|bulur|getirir)\s+m[iu]s[iu]n$/)||phrase.match(/^(?:ogrenci(?:yi)?|kursiyer)\s+(?:ara|bul)\s+(.+)$/)||phrase.match(/^(.+?)\s+(?:isimli ogrenciyi |ogrencisini )?(?:bul|ara)$/);
  const statusQuery=/\byoklama\w*\b/.test(phrase)&&/\b(alindi\w*|alinmis\w*|kontrol|eksik\w*|durum\w*|tamam\w*|bekleyen\w*|yapildi\w*|alinmadi\w*|alinan|alinmayan|alindi|var mi)\b/.test(phrase);
  if(statusQuery&&!reports){setTip("Yoklama özetini görüntüleme yetkiniz yok.");return}
  const kind=statusQuery?"attendance":/\bbugun\w*\b/.test(phrase)&&/bit(?:iyor|ecek|en)/.test(phrase)&&/ders|paket|donem/.test(phrase)?"ending":/^(?:bugun\w*|gunluk|operasyon).*(?:ozet|operasyon|program)/.test(phrase)?"daily":pay?"payment":search?"search":null;
  if(kind&&!reports){setTip("Bu sorguyu görüntüleme yetkiniz yok.");return}
  if(kind&&reports){
   setBusy(true);
   try{
    const result=await voiceReport(kind,(pay?.[1]||search?.[1]||"").replace(/(?:\s+icin|['’](?:nin|nun|in|un|yi|yu|i|u))$/,""));
    if(seq.current===id){setAnswer(result);if(voice)speak(result.text)}
   }catch{setTip("Sorgu tamamlanamadı. Bağlantınızı kontrol edin.")}
   finally{setBusy(false)}
   return;
  }
  if(/\byoklama\w*\b/.test(phrase)&&/\b(nasil|nerede|yapilmis|bak|bakalim|bakar|kontrol|alinmis|durumu|yapildi|tutuldu)\w*\b/.test(phrase)){
   setAnswer({text:"Yoklama kaydı değiştirilmedi. Seans ve tarih seçerek kontrol edebilirsiniz.",rows:[{label:"Yoklamayı aç",href:"/yoklama"}]});return;
  }
  const p=parse(input);
  if(p?.kind==="attendance"&&p.text){setSession(p.text);return}
  if(!p?.stem){
   setBusy(true);
   try{
    const help=await askAssistant("guide",input,"");
    if(seq.current===id)setAnswer({text:help.guide?[help.guide.title,...help.guide.steps].join(" "):help.text,
     rows:help.guide?[{label:help.guide.action,href:help.guide.href}]:[]});
   }catch{if(seq.current===id)setTip("Rehber yüklenemedi. Sorunuzu tekrar yazabilirsiniz.")}
   finally{setBusy(false)}
   return;
  }
  if(!manage){setTip("Bu öğrenci işlemi için yetkiniz yok.");return}
  setBusy(true);
  try{
   let found=await voiceStudent(p.stem);
   if(!found.length){
    const alt=p.stem.replace(p.kind==="makeup"?/([aeiou])y[ae]$|([^aeiou])[ae]$/ : /([aeiou])n(?:in|un)$|([^aeiou])(?:in|un)$/,"$1$2");
    if(alt!==p.stem)found=await voiceStudent(alt);
    if(found.length)setTip("Ek ayrıldı. Doğru öğrenciyi seçin.");
   }else if(found.length===1&&seq.current===id)choose(found[0],voice&&p.kind==="rights");
   if(seq.current!==id)return;
   setHits(found);setMakeup(p.kind==="makeup");setCount(p.count??1);setReason(p.reason||"");
   if(!found.length)setTip("Aktif öğrenci bulunamadı. Adı ve soyadı düzeltip tekrar deneyin.");
   else if(found.length>1)setTip("Aynı isimde birden fazla öğrenci var. Numarayı kontrol edin.");
  }catch{setTip("Ders hakları doğrulanamadı. Yetkinizi ve bağlantıyı kontrol edin.")}
  finally{setBusy(false)}
 }
 function listen(){
  if(listening){stop();return}
  clear();const w=window as any,R=w.SpeechRecognition||w.webkitSpeechRecognition;
  if(!R){setTip("Ses tanıma desteklenmiyor. Klavyedeki mikrofonu veya yazılı komutu kullanın.");return}
  try{
   const r=new R();mic.current=r;r.lang="tr-TR";r.interimResults=false;r.continuous=false;
   r.onresult=(ev:any)=>{if(mic.current!==r)return;const input=ev.results[0][0].transcript.trim();mic.current=null;setListening(false);void run(input,true)};
   r.onerror=()=>{if(mic.current===r)setTip("Ses alınamadı. Mikrofon iznini kontrol edin veya yazın.")};
   r.onend=()=>{if(mic.current===r){mic.current=null;setListening(false)}};
   setListening(true);r.start();
  }catch{stop();setTip("Mikrofon başlatılamadı. Komutu yazabilirsiniz.")}
 }
 async function request(){
  if(lock.current||done||!selected?.eligible||!makeup||!reason.trim()||!Number.isInteger(count)||count<1||count>100)return;
  lock.current=true;setBusy(true);
  try{
   const res=await fetch("/api/lesson-adjustments",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({request_type:"individual_compensation",student_id:selected.id,branch_id:selected.branch,group_id:selected.group,lesson_count:count,reason:reason.trim(),description:"Asistan üzerinden bireysel telafi talebi"})});
   const data=await res.json();
   if(!res.ok||!data.ok){setTip(data.error||"Talep kaydedilemedi.");return}
   setDone(true);setTip(data.message||"Talep onaya gönderildi.");
  }catch{setTip("Sonuç doğrulanamadı. Yeniden denemeden önce Onay Merkezi’ni kontrol edin.")}
  finally{lock.current=false;setBusy(false)}
 }
 const btn={border:"1px solid #c7daee",borderRadius:12,padding:"10px 14px",minHeight:44,fontWeight:700,color:"#103867",background:"white",cursor:"pointer"};
 const primary={...btn,background:"#134f99",color:"white"};
 const box=useRef<HTMLDialogElement>(null);

 const [sent,setSent]=useState(""),[opened,open]=useState(false);
 const feed=useRef<HTMLDivElement>(null),entry=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{if(sent)entry.current?.blur()},[sent]);
 useEffect(()=>{
   const el=box.current;
   if(!opened||!el)return;
   const root=document.documentElement,body=document.body;
   const x=window.scrollX,y=window.scrollY;
   const before=[root.style.overflow,body.style.overflow,body.style.position,body.style.top,body.style.width];
   root.style.overflow="hidden";body.style.overflow="hidden";body.style.position="fixed";body.style.top=-y+"px";body.style.width="100%";
   const vp=window.visualViewport;
   const fit=()=>{el.style.setProperty("--sa-h",(vp?.height??window.innerHeight)+"px");el.style.setProperty("--sa-y",(vp?.offsetTop??0)+"px")};
   fit();el.showModal();
   vp?.addEventListener("resize",fit);vp?.addEventListener("scroll",fit);
   return ()=>{
    vp?.removeEventListener("resize",fit);vp?.removeEventListener("scroll",fit);
    [root.style.overflow,body.style.overflow,body.style.position,body.style.top,body.style.width]=before;
    window.scrollTo({top:y,left:x,behavior:"instant"});
   }
 },[opened]);
 const icon=(path:string,size=21)=><svg aria-hidden="true" width={size} height={size} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
 const spark="M10 3Q11 11 19 12Q11 13 10 21Q9 13 1 12Q9 11 10 3ZM19 2v6m-3-3h6M20 17v4m-2-2h4";
 const prompts=[
 ["Bugünkü yoklama alındı mı?","M4 12l5 5L20 6"],
 ["Günlük operasyon özeti","M4 19V9m8 10V4m8 15v-7"],
 ["Bugün kimlerin kaydı bitiyor?","M4 6h16v15H4zM8 3v5m8-5v5M4 11h16M9 16h6"]
 ];
 const desk=<div className="saDesk">
 <style>{`.saWindow,.saDesk{--ink:#102750;--accent:#1556cf;color:var(--ink);font:400 15px/1.46 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:left;overflow-wrap:anywhere;background:#f6f9ff}
.saWindow::backdrop{background:#06193485;backdrop-filter:blur(4px)}
dialog.saWindow[open]{position:fixed;inset:var(--sa-y,0px) 0 auto;margin:0 auto;transform:none;box-sizing:border-box;width:min(100%,510px);max-width:100%;border:0;padding:0;height:var(--sa-h,100dvh);max-height:none;overflow:hidden;overscroll-behavior:none;box-shadow:0 20px 80px #00184233}
@media(min-width:560px) and (min-height:630px){dialog.saWindow[open]{height:min(760px,calc(var(--sa-h,100dvh) - 36px));top:calc(var(--sa-y,0px) + max(18px,(var(--sa-h,100dvh) - 760px)/2));border-radius:26px}}
.saDesk{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;height:100%;min-height:0;isolation:isolate}
.saDesk *{box-sizing:border-box;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere}
.saDesk button,.saDesk a{cursor:pointer;font:inherit;color:inherit;text-transform:none;letter-spacing:normal}
.saDesk button{border:none;background:none;min-height:44px;padding:0}
.saDesk button:disabled{opacity:.46;cursor:default}
.saDesk svg{flex:none}
.saTop,.saFoot,.saEntry,.saTitle,.saDesk .saQuick,.saIcon{display:flex;align-items:center;gap:10px}
.saTop{padding:calc(12px + env(safe-area-inset-top)) 16px 12px;background:white;border-bottom:1px solid #dde7f4}
.saTitle{flex:1;font-size:17px;font-weight:740}
.saIcon{justify-content:center;width:44px;height:44px;flex:none;border-radius:15px;color:white;background:linear-gradient(135deg,#05275e,#1758cf 62%,#00c6d9)}
.saTop button,.saEntry button{display:grid;place-items:center;width:44px;flex:none;border-radius:50%;color:#254570;background:#eff4fb}
.saFeed{min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y pinch-zoom;scroll-padding:14px;padding:20px 16px;background:radial-gradient(ellipse at 85% 0%,#dcf5ff,transparent 52%),linear-gradient(165deg,#edf2ff,#f8fbff 62%)}
.saFeed .saHello{font-size:clamp(23px,6.6vw,30px);letter-spacing:-.8px;font-weight:750;line-height:1.17;margin:12px 0 20px}
.saHello b{color:#135acb}
.saDesk .saQuick{background:white;border:1px solid #dce8f6;border-radius:16px;width:100%;padding:13px;margin:9px 0;text-align:left;font-size:14px;font-weight:600;box-shadow:0 3px 8px #193b7505}
.saQuick svg{color:#1460cc}
.saQuick span{flex:1}
.saFeed .saQuery{margin:0 0 16px auto;width:fit-content;max-width:90%;padding:11px 16px;background:#1355c4;color:white;border-radius:19px 19px 4px 19px}
.saReply{border-radius:5px 18px 18px;padding:15px;background:white;border:1px solid #dee9f6}
.saReply p{margin:5px 0 12px}
.saReply a{display:block;padding:11px 0;color:#114da5}
.saReply article{padding:0!important;background:none!important;margin:0!important}
.saReply article div,.saReply article label,.saReply fieldset,.saReply legend{min-width:0!important;max-width:100%!important;flex-wrap:wrap}
.saReply article div{grid-template-columns:minmax(0,1fr)!important}
.saReply :is(input:not([type=checkbox]),select,textarea){display:block;width:100%!important;min-width:0!important;max-width:100%!important;font-size:16px!important;min-height:44px;box-sizing:border-box!important;text-overflow:ellipsis;border-radius:10px;border:1px solid #bed1ea;background:white;color:#12325b;padding:8px}
.saReply input[type=date]{appearance:none;-webkit-appearance:none}
.saReply :is(button,a){white-space:normal!important;overflow-wrap:anywhere}
.saFoot{display:block;padding:10px 12px calc(12px + env(safe-area-inset-bottom));background:white;border-top:1px solid #e2ebf7}
.saEntry{gap:6px;border:1px solid #c8d9f2;border-radius:24px;padding:6px;background:#f7faff}
.saEntry:focus-within{border-color:#1966de;box-shadow:0 0 0 3px #1978ff15}
.saEntry textarea{flex:1;width:0;resize:none;min-height:44px;height:54px;padding:6px 5px;border:0;outline:none;white-space:pre-wrap;background:transparent;color:#102750;font-weight:400;font-family:inherit;font-size:16px!important;line-height:21px}
.saEntry button:last-child{background:#145aca;color:white}
.saFoot small{display:block;text-align:center;font-size:12px;color:#536d90;margin:6px 0 0}
.saInline{height:min(680px,85dvh);overflow:hidden;border:1px solid #d8e4f4;border-radius:18px}
@media(max-height:480px){.saTop{padding:4px 10px}.saFoot{padding:4px 8px}.saFeed{padding:10px}.saFoot small{display:none}}
`}</style>
 <div className="saTop"><div className="saTitle"><span className="saIcon">{icon(spark,26)}</span>Sprint Asistan</div>
 {sent&&<button type="button" aria-label="Yeni soru" disabled={busy} onClick={()=>{stop();recent.current=null;clear();setRaw("");if(feed.current)feed.current.scrollTop=0}}>{icon("M12 5v14M5 12h14")}</button>}
 {home&&<button type="button" aria-label="Kapat" onClick={()=>box.current?.close()}>{icon("M6 6l12 12M18 6L6 18")}</button>}</div>
 <div className="saFeed" ref={feed}>
 {!sent&&!tip&&!listening&&<><div className="saHello">Merhaba,<br/><b>hangi işlemi yapalım?</b></div>
 {reports&&prompts.map(([q,d])=><button type="button" key={q} className="saQuick" disabled={busy} onClick={()=>void run(q)}>{icon(d)}<span>{q}</span>{icon("M6 18L18 6H8m10 0v10",16)}</button>)}
 <details><summary style={{padding:"14px 0",cursor:"pointer",color:"#355b87"}}>Örnek komutlar ve sesli kullanım</summary>
 <p>Bugün gelen ön kayıtları göster · Bu hafta kimlerin ödemesi gerekiyor?</p><p>Bugün saat 19 grubunda gelenler Ayşe Yılmaz ve Ali Kaya</p>
 {reports&&<p>Kezban Hoca’ya bugün kaydı bitenleri gönder · Öğrenci ara Ali · Ali Kaya ödeme durumu · Veliye hatırlatma mesajı hazırla</p>}
 {manage&&<p>Ali Kaya 4.000 TL havale ödeme işle · Ali Kaya kaydını yenile · Yarın 10:00 aramayı hatırlat · Ali Kaya ders haklarını söyle · Ali Kaya 2 telafi ekle gerekçe havuz iptali</p>}
 <p>Tarayıcı sesi tanıma hizmetine iletebilir. Sesli sorgularda ödeme bilgileri dahil yanıtlar okunabilir.</p></details></>}
 {sent&&<><div className="saQuery">{sent}</div>
 {!busy&&<button type="button" style={btn} onClick={()=>{const value=sent;clear();setRaw(value);entry.current?.focus()}}>Soruyu düzenle</button>}</>}
 <div role="status">{busy?"Kontrol ediyorum…":listening?"Dinliyorum…":tip}</div>
 {(card||answer||session||selected||hits.length>0)&&<div className="saReply">
 {preview&&<fieldset style={{border:"1px solid #bed4fc",borderRadius:16,padding:14,display:"grid",gap:10}}>
 <legend>Kurum içi mesaj · Önizleme</legend>
 <label>Alıcı<select value={recipient} onChange={e=>selectPeer(e.target.value)}><option value="">Ekip üyesi seçin</option>{preview.people.map(p=><option key={p.id} value={p.id}>{p.full_name} · {p.role}</option>)}</select></label>
 <div style={{whiteSpace:"pre-wrap"}}>{preview.text}</div>
 <small>Tüm şubeler · Yalnızca yukarıdaki isimler paylaşılacak.</small>
 <button type="button" style={primary} disabled={busy||!recipient} onClick={deliver}>Onayla ve gönder</button>
 <button type="button" style={btn} onClick={()=>{showPreview(undefined);setTip("Gönderim iptal edildi.")}}>Vazgeç</button></fieldset>}
 {answer&&<div aria-live="polite"><p style={{whiteSpace:"pre-wrap"}}>{answer.text}</p><button type="button" style={btn} onClick={()=>speak(answer.text)}>Tekrar dinle</button>
 {answer.rows.map((row,i)=><Link key={i} href={row.href} style={{display:"block",paddingBlock:12,borderBottom:"1px solid #cadbed",color:"#154982"}}>{row.label}</Link>)}</div>}
 {card&&<CommandPanel key={sent} command={card} text={sent}/>}
 {session&&<AttendancePanel text={session} previewOnly/>}
 {!selected&&hits.map(h=><button type="button" style={btn} key={h.id} onClick={()=>choose(h,!makeup)}>{h.label}</button>)}
 {selected&&<div><strong>{selected.label}</strong><p>{selected.text}</p>
 <Link href={"/ogrenciler/"+selected.id+"#ders-hareketleri"}>Ders hareketlerini aç</Link>
 <button type="button" style={btn} onClick={()=>speak(selected.text)}>Sesli oku</button>
 {makeup&&!done&&(selected.eligible?<fieldset disabled={busy} style={{border:0,minWidth:0,padding:0,display:"grid",gap:8}}>
 <legend>Telafi talebi · Dönem başlangıcı {selected.period}</legend>
 <label>Ders sayısı <input type="number" min={1} max={100} value={count||""} onChange={e=>setCount(Number(e.target.value))}/></label>
 <label>Gerekçe <input style={{width:"100%",boxSizing:"border-box"}} maxLength={250} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <button type="button" style={primary} disabled={!Number.isInteger(count)||count<1||count>100||!reason.trim()} onClick={request}>{count} ders için onaya gönder</button></fieldset>:<p>Önce aktif dönem ve başlangıç durumunu kontrol edin.</p>)}</div>}

 </div>}</div>
 <div className="saFoot">
 <div className="saEntry">
 <button type="button" aria-label={listening?"Dinlemeyi durdur":"Sesli komut"} disabled={busy} onClick={listen}>{icon(listening?"M6 6h12v12H6z":"M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v3")}</button>
 <textarea ref={entry} aria-label="Sesli komut metni" placeholder="Sprint’e sor…" rows={2} value={sent?"":raw} readOnly={busy||listening} onChange={e=>{clear();setRaw(e.target.value)}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!busy&&!listening&&!sent&&raw.trim())void run(raw)}}}/>
 <button type="button" aria-label="Gönder" disabled={busy||listening||!!sent||!raw.trim()} onClick={()=>void run(raw)}>{icon("M12 20V4M5 11l7-7 7 7")}</button></div>
 {sent||listening?<button type="button" style={{width:"100%",fontSize:13}} onClick={stop}>Sesi durdur</button>:<small>Mikrofon yalnızca dokunduğunuzda açılır.</small>}
 </div></div>;
 if(!home)return <details onToggle={e=>{if(!e.currentTarget.open){stop();recent.current=null;clear();setRaw("")}}}><summary style={{cursor:"pointer",paddingBlock:12}}>Sprint Asistan · Sesli ve yazılı komutlar</summary><div className="saInline">{desk}</div></details>;
 return <div style={{gridColumn:"1/-1",minWidth:0,marginBlock:10}}>
 <button type="button" aria-label="Sprint Asistan’ı aç" onClick={()=>open(true)} style={{...primary,display:"flex",alignItems:"center",justifyContent:"center",gap:10,width:"100%",padding:4,background:"linear-gradient(130deg,#08255d,#165ed6 65%,#04abc7)",borderRadius:15}}>
 {icon(spark,26)}<span>Sprint Asistan</span></button>
 {opened&&createPortal(<dialog className="saWindow" ref={box} aria-label="Sprint Asistan" onClose={()=>{stop();recent.current=null;clear();setRaw("");open(false)}}>{desk}</dialog>,document.body)}</div>
}
