import { requireProfile } from "@/lib/auth/profile";
import CompensationManagementClient from "./compensation-management-client";
import "../ogrenciler/[id]/compensation-plan.css";
import "./compensation-management.css";
export const dynamic="force-dynamic";
export default async function Page(){const profile=await requireProfile(["owner","admin","branch_manager"]);return <>{profile.is_active && profile.organization_id==="2aa21b5f-ba88-484e-b450-e50bcc7f2f7d" && ["owner","admin"].includes(profile.base_role)&&<div style={{maxWidth:1140,margin:"8px auto",padding:"0 16px",textAlign:"right"}}><a style={{display:"inline-block",padding:"12px 16px",background:"#e8f2ff",color:"#104f9a",borderRadius:12,fontWeight:700}} href="/telafi-yonetimi/test">Test Modu</a></div>}<CompensationManagementClient/></>}
