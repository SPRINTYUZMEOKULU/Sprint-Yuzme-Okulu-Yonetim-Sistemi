import { loadStartingCenter } from "@/lib/enrollment/starting-center";
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth/profile";
export const dynamic = "force-dynamic";

const ROLES = ["owner","admin","branch_manager","registration_staff","accounting","coach"] as const;

export async function GET(){
  try{
    const profile=await requireProfile([...ROLES]);
    const organizationId=profile.organization_id;
    if(!organizationId)return NextResponse.json({ok:true,count:0,waitingToStart:0,waitingFirstAttendance:0,students:[]});
    return NextResponse.json(await loadStartingCenter(organizationId));
  }catch(error){return NextResponse.json({ok:false,error:error instanceof Error?error.message:"Başlayacak kursiyerler yüklenemedi."},{status:500});}
}
