"use client";

import {backWithinPanel} from "../components/panel-origin";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

export default function AttendanceBackButton({ children }: { children: ReactNode }) {
  const router = useRouter();

  function goBack() {
    backWithinPanel(router,()=>router.replace(location.pathname==="/yoklama"?"/":"/yoklama"));
  }

  return (
    <button type="button" className="saTopNavItem" onClick={goBack}
      aria-label="Önceki ekrana geri dön" style={{ font: "inherit", cursor: "pointer", textAlign: "left" }}>
      {children}
    </button>
  );
}
