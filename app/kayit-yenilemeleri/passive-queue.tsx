import Link from 'next/link';
import {renewals,portalDb,waiting} from '@/lib/guardian/passive';
import s from '../veli-paneli/passive.module.css';

export default async function PassiveQueue({org,actor}:{org:string;actor:string}){
 const db=portalDb();
 const [items,contacts]=await Promise.all([
  renewals(org).in('status',waiting).limit(20),
  db.from('system_notifications').select('id,body').eq('organization_id',org).eq('recipient_profile_id',actor).eq('event_key','login_support_renewal').eq('is_read',false).order('created_at',{ascending:false}).limit(20)
 ]);
 if(items.error||contacts.error)return <p role="alert">Yenileme talepleri yüklenemedi.</p>;
 if(!items.data?.length&&!contacts.data?.length)return null;
 const ids=(items.data||[]).map(x=>x.student_id);
 const students=ids.length?await db.from('students').select('id,first_name,last_name,status').eq('organization_id',org).eq('is_deleted',false).in('id',ids):{data:[]};
 return <section className={s.queue}><h2>Yenileme talepleri</h2>
 {items.data?.map(row=>{
 const student=students.data?.find(c=>c.id===row.student_id);
 return <article className={s.row} key={row.id}>
 {student?.status==='passive'&&<span className={s.badge}>Pasif Kursiyer</span>}
 <strong>{student?student.first_name+' '+student.last_name:'Kursiyer bilgisi doğrulanamadı'}</strong>
 Kursiyer yeniden kayıt için bilgi istiyor.
 <Link className={s.primary} href={'/veli-talepleri?request='+row.id+'#talep-'+row.id}>Talebi incele</Link></article>})}
 {contacts.data?.map(row=><article key={row.id} className={s.row}><span className={s.badge}>Giriş ekranı · Kimlik doğrulanmadı</span><p style={{whiteSpace:'pre-line'}}>{row.body}</p><Link href="/bildirimler">Bildirimlere git →</Link></article>)}
 </section>;
}
