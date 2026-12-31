import {createClient} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
export const subject='Kayıt yenileme talebi';
export const waiting=['new','reviewing','approval_pending'];
export const states:Record<string,string>={new:'Alındı',reviewing:'İnceleniyor',approval_pending:'Onay bekliyor',answered:'Yanıtlandı',resolved:'Çözüldü',rejected:'Reddedildi',archived:'Arşivlendi'};
export function portalDb(){
 return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
}
export type Child={id:string;first_name:string;last_name:string;status:string};
export function choosePassive(children:Child[],id?:string){
 const selected=id?children.find(c=>c.id===id):children.find(c=>c.status==='active')??children[0];
 return selected?.status==='passive'?selected:null;
}
// This directory is separate from the active-only authorisation for course data.
export async function directory(profile:{id:string;organization_id:string|null;role:string;is_active:boolean}):Promise<Child[]>{
 if(!profile.organization_id||!profile.is_active||profile.role!=='guardian')return [];
 const {data,error}=await portalDb().from('students')
 .select('id,first_name,last_name,status,guardian_students!inner(guardians!inner(id))')
 .eq('organization_id',profile.organization_id).eq('is_deleted',false).in('status',['active','passive'])
 .eq('guardian_students.portal_access',true).eq('guardian_students.guardians.organization_id',profile.organization_id)
 .eq('guardian_students.guardians.auth_user_id',profile.id).eq('guardian_students.guardians.is_active',true)
 .eq('guardian_students.guardians.login_enabled',true).order('first_name');
 if(error)throw new Error('Kursiyer bağlantıları doğrulanamadı.');
 return (data||[]).map(({id,first_name,last_name,status})=>({id,first_name,last_name,status}));
}
export function renewalId(org:string,user:string,child:string,previous:string){
 // Concurrent clicks on the same renewal cycle share one primary key.
 const h=createHash('sha256').update(JSON.stringify(['passive-renewal',org,user,child,previous])).digest('hex');
 return [h.slice(0,8),h.slice(8,12),'8'+h.slice(13,16),'a'+h.slice(17,20),h.slice(20,32)].join('-');
}
export function renewals(org:string){
 return portalDb().from('guardian_requests').select('id,status,student_id,created_at')
 .eq('organization_id',org).like('request_number','VTL-R-%').order('created_at',{ascending:false});
}
