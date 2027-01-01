"use client";
import {useRef} from "react";

function Icon({path}:{path:string}){
 return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
}
export default function SchoolMenu({phone}:{phone:string}){
 const ref=useRef<HTMLDetailsElement>(null);
 const digits=phone.replace(/\D/g,"").replace(/^90(?=\d{10}$)/,"0");
 const display=digits.replace(/^(\d{4})(\d{3})(\d{2})(\d{2})$/,"$1 $2 $3 $4");
 function close(){
  if(!ref.current)return;
  ref.current.open=false;
  ref.current.querySelector("summary")?.focus({preventScroll:true});
 }
 const links=[
  ["Ana sayfa","https://sprintyuzmekursu.com/","M2 11 12 2l10 9M5 9v12h5v-7h4v7h5V9"],
  ["SprintOS girişi","/login","M10 3h10v18H10M2 12h13m-5-5 5 5-5 5"],
  ["Okulu ara",phone?"tel:"+phone.replace(/[^+0-9]/g,""):"","M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4q0 3-4 2C10 20 4 14 3 7Q2 3 5 3Z"],
  ["Kişisel verilerin korunması","https://sprintyuzmekursu.com/gizlilik-politikasi/","M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6"]
 ];
 return <details className="schoolMenu" ref={ref} onKeyDown={e=>{if(e.key==="Escape")close()}} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}>
  <summary aria-label="Menü"><Icon path="M3 5h18M3 12h18M3 19h18"/><Icon path="M4 4l16 16M20 4 4 20"/></summary>
  <div aria-hidden="true" className="menuShade" onClick={close}/>
  <nav aria-label="Ön kayıt menüsü">
   <strong>Menü</strong>
   {links.map(([label,href,path])=>href?<a key={label} href={href}>
    <span><Icon path={path}/></span>
    <span>{label}{href.startsWith("tel:")&&<small>{display}</small>}</span>
    <Icon path="m9 6 6 6-6 6"/>
   </a>:null)}
   <div>Butik gruplar · Uzman antrenörler<br/>Hızlı dönüş</div>
  </nav>
 </details>
}
