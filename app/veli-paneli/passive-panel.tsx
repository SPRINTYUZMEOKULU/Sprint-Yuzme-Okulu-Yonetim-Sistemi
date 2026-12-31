import Link from 'next/link';
import PendingSubmitButton from '@/app/ogrenciler/[id]/pending-submit-button';
import {portalDb,renewals,states,waiting,type Child} from '@/lib/guardian/passive';
import {requestRenewal} from './passive-action';
import s from './passive.module.css';

export function Students({childrenList,preview,selected}:{childrenList:Child[];preview?:string;selected?:Child}){
 return <details className={s.switch}><summary>{selected?selected.first_name+' '+selected.last_name:'Pasif kayıtlar'}</summary>
 {childrenList.filter(c=>c.id!==selected?.id).map(c=><Link key={c.id} prefetch={false} href={'/veli-paneli?child='+c.id+(preview?'&previewGuardian='+preview:'')}>{c.first_name} {c.last_name} · {c.status==='active'?'Aktif':'Pasif'}</Link>)}</details>;
}

export default async function PassivePanel({student,childrenList,org,user,preview,failed,page}:{student:Child;childrenList:Child[];org:string;user:string;preview?:string;failed:boolean;page?:string}){
 const index=Math.min(999,Math.max(0,Math.floor(Number(page)||0)));
 const [history,current]=await Promise.all([
  portalDb().from('guardian_requests').select('id,subject,description,guardian_response,status,created_at')
   .eq('organization_id',org).eq('guardian_id',user).eq('student_id',student.id).order('created_at',{ascending:false}).order('id').range(index*10,index*10+10),
  renewals(org).eq('guardian_id',user).eq('student_id',student.id).in('status',waiting).limit(1)
 ]);
 const url='/veli-paneli?child='+student.id+(preview?'&previewGuardian='+preview:'')+'&page=';
 return <main className={s.shell}>
 <header className={s.bar}><img src="/sprint-logo.png" width="74" height="74" alt="Sprint Yüzme Okulu"/><a href={preview?'/veliler/'+preview:'/auth/signout'}>{preview?'Geri':'Çıkış'}</a></header>
 <div className={s.wrap}>
 {childrenList.length>1?<Students childrenList={childrenList} selected={student} preview={preview}/>:<strong>{student.first_name} {student.last_name}</strong>}
 <section className={s.card}>
 <span className={s.badge}>Ⅱ　Pasif kayıt</span>
 <h1>Kursiyer kaydınız pasif</h1>
 <p>Ders programı, yoklama ve ders hakları yalnızca aktif kursiyerler için görüntülenebilir.</p>
 {failed&&<p role="alert">Talebiniz doğrulanamadı. Lütfen tekrar deneyin veya bizi arayın.</p>}
 {preview?<p>Yönetim önizlemesinde başvuru yapılamaz.</p>:current.error?<p role="alert">Yenileme durumu alınamadı.</p>:current.data?.length?<strong role="status">Yenileme talebiniz alındı.</strong>:<form action={requestRenewal}>
 <input type="hidden" name="child" value={student.id}/><PendingSubmitButton className={s.primary} pendingText="Gönderiliyor…">Kayıt yenileme talebi oluştur</PendingSubmitButton></form>}
 <a className={s.chat} target="_blank" rel="noopener noreferrer" href={'https://wa.me/905518968319?text='+encodeURIComponent('Merhaba, pasif kursiyer kaydım hakkında bilgi almak istiyorum.')}>WhatsApp ile iletişime geç</a>
 </section>
 <h2>Önceki taleplerim</h2>
 {history.error?<p>Talepler yüklenemedi.</p>:!history.data?.length?<p>Bu sayfada talep bulunmuyor.</p>:history.data.slice(0,10).map(row=><details key={row.id} className={s.row}><summary>{row.subject}<small>{states[row.status]||'Kaydedildi'} · {new Date(row.created_at).toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul'})}</small></summary><p>{row.description}</p>{row.guardian_response&&<p>Yönetimin yanıtı — {row.guardian_response}</p>}</details>)}
 {index>0&&<Link href={url+(index-1)}>← Önceki　</Link>}{(history.data?.length||0)>10&&<Link href={url+(index+1)}>Sonraki →</Link>}
 <a className={s.support} href="tel:+905518968319">SPRİNT Bilgilendirme Hattı<br/><strong>0551 896 83 19</strong></a>
 </div></main>;
}
