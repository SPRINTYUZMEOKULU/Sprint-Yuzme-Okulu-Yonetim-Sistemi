'use client';
import {portalMessage} from "@/lib/messaging/message-subject";
import MessageText from "@/app/components/message-text";
import UiIcon from "@/app/components/ui-icon";
import {createClient} from '@/lib/supabase/browser';
import {useRouter} from 'next/navigation';
import {guardianNotificationPath} from '@/lib/guardian/notification-visibility';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {formatDisplayDateTime} from '@/lib/dates/display';
type Notice={id:string;title:string;body:string;target_path:string;created_at:string};
export default function GuardianNotifications({full=false}:{full?:boolean}={}){
 const [notices,setNotices]=useState<Notice[]>([]),[open,setOpen]=useState(false),[error,setError]=useState(''),[marking,setMarking]=useState<string|null>(null);
 const pathname=usePathname(),router=useRouter();
 const [profileId,setProfileId]=useState<string|null>(null);
 const markLock=useRef(false);
 const requestVersion=useRef(0),container=useRef<HTMLDivElement>(null);
 const refresh=useCallback(async()=>{const version=++requestVersion.current;try{const res=await fetch('/api/guardian-notifications',{cache:'no-store'});if(!res.ok)throw Error();const data=await res.json();if(version!==requestVersion.current)return;setNotices(Array.isArray(data.notifications)?data.notifications.map((n:Notice)=>({...n,...portalMessage(n.title,n.body)})):[]);setProfileId(data.profileId||null);setError('');}catch{if(version===requestVersion.current)setError('Bildirimler yüklenemedi.');}},[]);
 useEffect(()=>{setOpen(false);void refresh();const focus=()=>{if(document.visibilityState==='visible')void refresh();};window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);const timer=window.setInterval(focus,20000);return()=>{window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};},[pathname,refresh]);
 useEffect(()=>{
  if(!profileId)return;
  let cleanup:(()=>void)|undefined;
  try{const db=createClient();const channel=db.channel(`guardian-notices:${profileId}`).on('postgres_changes',{event:'*',schema:'public',table:'system_notifications',filter:`recipient_user_id=eq.${profileId}`},()=>{void refresh();router.refresh();}).subscribe();cleanup=()=>{try{void Promise.resolve(db.removeChannel(channel)).catch(()=>{});}catch{}};}
  catch{/* Real-time may be unavailable on older browsers; focus and polling remain active. */}
  return()=>cleanup?.();
 },[profileId,router,refresh]);
 useEffect(()=>{if(!open)return;const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!container.current?.contains(event.target))setOpen(false);};document.addEventListener('keydown',escape);document.addEventListener('pointerdown',outside);return()=>{document.removeEventListener('keydown',escape);document.removeEventListener('pointerdown',outside);};},[open]);
 async function mark(id:string){if(markLock.current)return;markLock.current=true;setMarking(id);setError('');try{const res=await fetch('/api/guardian-notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});if(!res.ok)throw Error();setNotices(rows=>rows.filter(n=>n.id!==id));}catch{setError('Okundu bilgisi kaydedilemedi.');}finally{markLock.current=false;setMarking(null);}}
 if(full)return <><GuardianPush key={profileId||"loading"} ready={!!profileId}/><h2>Son bildirimler</h2>{error?<p role="alert">{error}</p>:!notices.length?<p className="vCard">{profileId?"Okunmamış bildiriminiz yok.":"Yükleniyor…"}</p>:notices.map(n=><section key={n.id} className="vCard"><Link href={guardianNotificationPath(n.target_path)||"/veli-paneli"}><h2><MessageText text={n.title}/></h2><p><MessageText text={n.body}/></p></Link><button disabled={!!marking} className="vBtn" onClick={()=>void mark(n.id)}>Okundu olarak işaretle</button></section>)}</>;
 return <div className="guardianNotifications" ref={container}><button type="button" className={"guardianNotificationButton"+(notices.length?" guardianAttention":"")} aria-label={`Bildirimler, ${notices.length} okunmamış`} aria-expanded={open} aria-controls="guardian-notification-list" onClick={()=>{setOpen(!open);if(!open)void refresh();}}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>{notices.length?<b>{notices.length}</b>:null}</button>{open?<section id="guardian-notification-list" className="guardianNotificationList" aria-label="Bildirimler"><div className="guardianCardHeader"><strong>Bildirimler</strong><button onClick={()=>setOpen(false)} aria-label="Bildirimleri kapat"><UiIcon name="close" size={18}/></button></div><Link href="/veli-paneli?view=bildirim" onClick={()=>setOpen(false)}>Telefon bildirimlerini yönet</Link>{error?<p role="alert">{error}</p>:null}{!error&&!notices.length?<p>Okunmamış bildiriminiz yok.</p>:null}{notices.map(n=><article key={n.id}><Link href={guardianNotificationPath(n.target_path)||'/veli-paneli'} onClick={()=>setOpen(false)}><strong><MessageText text={n.title}/></strong><p><MessageText text={n.body}/></p><time>{Number.isNaN(Date.parse(n.created_at))?"":formatDisplayDateTime(new Date(n.created_at))}</time></Link><button type="button" disabled={marking!==null} onClick={()=>void mark(n.id)}>{marking===n.id?"Kaydediliyor…":"Okundu olarak işaretle"}</button></article>)}<button onClick={()=>void refresh()}>Yenile</button></section>:null}</div>;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function GuardianPush({ready}:{ready:boolean}){
 const [state,setState]=useState('checking');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
   if(!ready)return;
   if(!('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window)){
     setState('unsupported');return;
   }
   setState(Notification.permission);
 },[ready]);
 async function enable(){
   if(lock.current||!ready)return;
   lock.current=true;setBusy(true);setMessage('');
   try{
     const permission=await Notification.requestPermission();
     if(permission!=='granted'){setState(permission);return;}
     const key=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
     if(!key)throw Error();
     await navigator.serviceWorker.register('/sw.js');
     const reg=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error()),12000))]);
     const sub=await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(key)});
     const res=await fetch('/api/push/subscribe',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:sub.endpoint,keys:sub.toJSON().keys,deviceName:'Veli portalı'})});
     const saved=await res.json();
     if(!res.ok||!saved.ok||!saved.subscriptionId)throw Error();
     try{localStorage.removeItem('sprintos_push_disabled_v1');localStorage.removeItem('sprintos_push_prompt_dismissed_v1')}catch{}
     setState('registered');window.dispatchEvent(new Event('sprintos:push-changed'));
   }catch{setState('retry');setMessage('Cihaz kaydı doğrulanamadı. Bağlantınızı ve bildirim iznini kontrol edin.')}
   finally{lock.current=false;setBusy(false)}
 }
 async function test(){
   if(lock.current||state!=='registered')return;
   lock.current=true;setBusy(true);setMessage('');
   try{
     const response=await fetch('/api/push/test?delay=15',{method:'POST',credentials:'same-origin'});
     const data=await response.json();
     if(!response.ok||!data.scheduled||!data.ok)throw Error();
     setMessage('Test 15 saniye sonra gönderilecek. Uygulamayı kapatıp kilit ekranınızı kontrol edin.');
   }catch{setMessage('Test başlatılamadı. Cihaz kaydını yenileyin.');setState('retry')}
   finally{lock.current=false;setBusy(false)}
 }
 return <section className="vCard"><h2>Telefon bildirimleri</h2>
 {state==='checking'?<p>Hesap kontrol ediliyor…</p>:state==='unsupported'?<p>Bu tarayıcıda telefon bildirimi kullanılamıyor. iPhone’da Safari üzerinden Paylaş → Ana Ekrana Ekle seçeneğini kullanın ve SprintOS’u simgesinden açın.</p>:state==='denied'?<p>Bildirim izni kapalı. Cihaz ayarlarından SprintOS bildirimlerini açıp bu sayfayı yenileyin.</p>:state==='registered'?<>
 <p>Bu cihaz hesabınıza kaydedildi. Test, hesabınıza bağlı tüm etkin cihazlara gider.</p>
 <button className="vBtn" type="button" disabled={busy} onClick={test}>15 saniye sonra test bildirimi gönder</button></>:<>
 <p>{state==='granted'?'Tarayıcı izni açık. Bu cihazın hesabınıza bağlı olduğunu doğrulayın.':'Ödeme ve ders bildirimlerini almak için kendi cihazınızda izin verin.'}</p>
 <button className="vBtn" type="button" disabled={busy||!ready} onClick={enable}>{busy?'Kaydediliyor…':state==='granted'?'Cihaz kaydını doğrula':'Bildirimleri aç'}</button></>}
 <div role="status">{message}</div></section>
}
