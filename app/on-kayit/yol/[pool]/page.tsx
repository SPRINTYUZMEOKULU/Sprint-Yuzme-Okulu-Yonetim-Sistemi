import { pools } from "@/lib/registrations/directions";
import { notFound } from "next/navigation";
type Props={params:Promise<{pool:string}>};
async function venue(p:Props){
 const {pool}=await p.params;
 if(pool!=="meltem" && pool!=="muratpasa" && pool!=="ogretmenevi" && pool!=="lara")notFound();
 return pools[pool];
}
export async function generateMetadata(p:Props){
 const title="Sprint Yüzme Okulu · "+(await venue(p)).name;
 return {title:{absolute:title},description:"Havuza yol tarifi",openGraph:{title,description:"Antalya · Havuza yol tarifi"}};
}
export default async function RoutePage(p:Props){
 const {name,coords}=await venue(p);
 const button={display:"block",padding:16,marginTop:12,borderRadius:14,background:"#095bc8",color:"white",fontWeight:700,textDecoration:"none"};
 return <main style={{maxWidth:460,margin:"8vh auto",padding:24,textAlign:"center",color:"#0c2849"}}>
 <b>SPRİNT YÜZME OKULU</b><h1 style={{fontSize:26,margin:"24px 0"}}>{name}</h1>
 <p>Antalya · Havuza yol tarifi</p>
 <a style={button} href={"https://www.google.com/maps/dir/?api=1&destination="+coords}>Google Haritalar ile yol tarifi</a>
 <a style={{...button,background:"#10335c"}} href={"https://maps.apple.com/?daddr="+coords}>Apple Haritalar ile yol tarifi</a>
 <a style={{...button,background:"#eff6ff",color:"#10335c"}} href="tel:+905518968319">Okulu ara</a></main>
}
