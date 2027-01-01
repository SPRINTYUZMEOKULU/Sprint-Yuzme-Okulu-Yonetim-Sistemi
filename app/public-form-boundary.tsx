"use client";
import {usePathname} from "next/navigation";
import type {ReactNode} from "react";
export default function PanelOnly({children}:{children:ReactNode}){
 const path=usePathname();
 return path==="/on-kayit" || path?.startsWith("/on-kayit/") ? null : <>{children}</>;
}
