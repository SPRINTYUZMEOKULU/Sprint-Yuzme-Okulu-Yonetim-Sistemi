"use client";

import { usePathname, useRouter } from "next/navigation";
import UiIcon from "./ui-icon";

type NavigationHistory = {
  currentEntry?: { index: number };
  entries(): { index: number; url?: string | null }[];
};

export function panelParent(pathname: string): string {
  const [module, detail] = pathname.split("/").filter(Boolean);
  if (module === "kayit-tamamlama") return "/kesin-kayit-merkezi";
  if (module === "odeme-bilgileri") return "/fatura-merkezi/guvenli";
  if (module === "fatura-merkezi") {
    return detail && detail !== "guvenli" ? "/fatura-merkezi/guvenli" : "/";
  }
  return detail ? "/" + module : "/";
}

export default function PanelBackButton({className}: {className: string}) {
  const pathname = usePathname();
  const router = useRouter();
  function goBack() {
    const history = (window as Window & {navigation?: NavigationHistory}).navigation;
    const index = history?.currentEntry?.index;
    const previous = index === undefined ? undefined : history?.entries().find(entry => entry.index === index - 1);
    if (previous?.url && new URL(previous.url).origin === window.location.origin) {
      router.back();
    } else {
      router.replace(panelParent(pathname));
    }
  }
  return <button type="button" className={className} onClick={goBack} aria-label="Geri dön" title="Geri dön">
    <UiIcon name="arrowLeft" size={22}/>
  </button>;
}
