import {schoolRoute} from "@/lib/registrations/directions";
import {notFound,redirect} from "next/navigation";
export default async function RoutePage({params}:{params:Promise<{pool:string}>}){
 const {pool}=await params;
 if(pool!=="meltem" && pool!=="muratpasa" && pool!=="ogretmenevi" && pool!=="lara")notFound();
 redirect(schoolRoute(pool));
}
