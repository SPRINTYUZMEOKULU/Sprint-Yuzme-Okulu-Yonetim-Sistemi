"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";
import type {useRouter} from "next/navigation";

const key="sprint:panel:origin:v1:";
function safe(raw:string){
  try{
    const u=new URL(raw,location.href);
    if(u.origin!==location.origin || /^\/(?:api|auth|login|logout)(?:\/|$)/.test(u.pathname)||u.pathname.startsWith("//"))return null;
    return u;
  }catch{return null}
}
export function rememberOrigin(dest:string){
  const target=safe(dest);
  if(!target || target.pathname===location.pathname)return;
  try{
    sessionStorage.setItem(key+target.pathname+target.search,JSON.stringify({
      path:location.pathname+location.search+location.hash,at:Date.now(),depth:history.length
    }));
  }catch{}
}
export function usePanelOrigin(){
  const pathname=usePathname();
  useEffect(()=>{
    const track=(e:MouseEvent)=>{
      if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const a=e.target instanceof Element?e.target.closest<HTMLAnchorElement>("a[href]"):null;
      if(a && !a.download && (!a.target||a.target==="_self"))rememberOrigin(a.href);
    };
    document.addEventListener("click",track,true);
    return ()=>document.removeEventListener("click",track,true);
  },[pathname]);
}
export function backWithinPanel(router:ReturnType<typeof useRouter>,fallback:()=>void){
  const nav=(window as Window & {navigation?:{currentEntry?:{index:number};entries():{index:number;url?:string|null}[]}}).navigation;
  const index=nav?.currentEntry?.index;
  const prior=index===undefined?null:nav?.entries().find(x=>x.index===index-1)?.url;
  const dest=safe(prior||"");
  const slot=key+location.pathname+location.search;
  let saved;
  try{saved=JSON.parse(sessionStorage.getItem(slot)||"null");sessionStorage.removeItem(slot)}catch{}
  const from=saved && Date.now()-saved.at<1800000 && typeof saved.path==="string"?safe(saved.path):null;
  if(prior && dest && dest.href!==location.href){router.back();return}
  if(from && from.pathname!==location.pathname){
    if(!nav && history.length===saved.depth+1){router.back();return}
    router.replace(from.pathname+from.search+from.hash);return
  }
  fallback();
}
