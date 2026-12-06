"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export default function RenewalDecisionCenter() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!/^\/ogrenciler\/[^/]+$/.test(pathname) || searchParams.get("renewal") !== "1") return;
    const timer = window.setTimeout(() => window.dispatchEvent(new CustomEvent("sprint:open-renewal")), 350);
    return () => window.clearTimeout(timer);
  }, [pathname, searchParams]);

  return null;
}
