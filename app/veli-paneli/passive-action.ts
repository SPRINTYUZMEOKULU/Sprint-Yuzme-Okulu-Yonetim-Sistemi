'use server';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {requireProfile} from '@/lib/auth/profile';
import {directory,choosePassive,portalDb,renewalId,renewals,subject,waiting} from '@/lib/guardian/passive';

export async function requestRenewal(form:FormData){
 const profile=await requireProfile(['guardian']);
 const org=profile.organization_id;
 const id=String(form.get('child')||'');
 if(!org||!id||profile.base_role!=='guardian'||!choosePassive(await directory(profile),id))redirect('/veli-paneli');
 const path='/veli-paneli?child='+encodeURIComponent(id);
 const {data,error}=await renewals(org).eq('guardian_id',profile.id).eq('student_id',id).limit(1);
 if(error)redirect(path+'&renew=error');
 const last=data?.[0];
 if(last&&waiting.includes(last.status))redirect(path);
 const key=renewalId(org,profile.id,id,last?.id||'');
 const result=await portalDb().from('guardian_requests').insert({
  id:key,organization_id:org,guardian_id:profile.id,student_id:id,
  request_number:'VTL-R-'+key.replaceAll('-','').slice(0,12).toUpperCase(),
  category:'other',priority:'normal',status:'new',subject,
  description:'Kursiyer yeniden kayıt için bilgi istiyor.'
 });
 if(result.error&&result.error.code!=='23505')redirect(path+'&renew=error');
 for(const page of ['/veli-paneli','/veli-talepleri','/kayit-yenilemeleri'])revalidatePath(page);
 redirect(path);
}
