"use client";

import { useEffect, useRef, useMemo, useState } from "react";
import { Icons } from "../../components/dashboard-icons";
import { usePathname, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";

const tabs = [
  { id: "genel-bilgiler", label: "Genel Bilgiler" },
  { id: "kurs-kaydi", label: "Kayıt ve Program" },
  { id: "odeme", label: "Ödeme ve Kasa" },
  { id: "yoklama", label: "Yoklama" },
  { id: "ders-hareketleri", label: "Ders ve Telafi" },
  { id: "saglik", label: "Sağlık ve Beyanlar" },
  { id: "notlar", label: "Notlar" },
  { id: "mesajlar", label: "Mesajlar" },
  { id: "islem-gecmisi", label: "İşlem Geçmişi" },
  { id: "gelisim", label: "Gelişim" },
] as const;

type TabId = (typeof tabs)[number]["id"];
type TabMeta = Partial<Record<TabId, { count?: number; ready?: boolean }>>;

const targetToTab: Record<string, TabId> = {
  "tum-bilgiler": "genel-bilgiler",
  "genel-bilgiler": "genel-bilgiler",
  gelisim: "gelisim",
  odemeler: "odeme",
  duzenle: "genel-bilgiler",
  "kurs-kaydi": "kurs-kaydi",
  odeme: "odeme",
  yoklama: "yoklama",
  "ders-hareketleri": "ders-hareketleri",
  saglik: "saglik",
  notlar: "notlar",
  mesajlar: "mesajlar",
  "islem-gecmisi": "islem-gecmisi",
};

const panelToTab: Record<string, TabId> = {
  growth: "gelisim",
  general: "genel-bilgiler",
  registration: "kurs-kaydi",
  finance: "odeme",
  attendance: "yoklama",
  lessons: "ders-hareketleri",
  health: "saglik",
  notes: "notlar",
  messages: "mesajlar",
  history: "islem-gecmisi",
};

const tabToLegacyPanel: Record<TabId, string> = {
  gelisim: "growth",
  "genel-bilgiler": "general",
  "kurs-kaydi": "registration",
  odeme: "finance",
  yoklama: "attendance",
  "ders-hareketleri": "lessons",
  saglik: "health",
  notlar: "notes",
  mesajlar: "messages",
  "islem-gecmisi": "history",
};

function tabForHash(hash: string): TabId {
  return targetToTab[hash.replace(/^#/, "")] ?? "genel-bilgiler";
}

function headingTab(element: HTMLElement): TabId | null {
  const text = (element.textContent || "").toLocaleUpperCase("tr-TR");
  if (text.includes("ANTRENÖR RAPORLARI")) return "ders-hareketleri";
  if (text.includes("KAYIT GEÇMİŞİ")) return "kurs-kaydi";
  if (text.includes("KAYIT DURUMU")) return "kurs-kaydi";
  if (text.includes("MESAJ GEÇMİŞİ")) return "mesajlar";
  if (text.includes("İŞLEM GEÇMİŞİ")) return "islem-gecmisi";
  if (text.includes("NOTLAR")) return "notlar";
  return null;
}

function tabForElement(element: HTMLElement): TabId | null {
  const panel = element.dataset.filePanel;
  if (panel && panelToTab[panel]) return panelToTab[panel];
  if (element.id && targetToTab[element.id]) return targetToTab[element.id];

  for (const node of Array.from(
    element.querySelectorAll<HTMLElement>("[data-file-panel]"),
  )) {
    const nestedPanel = node.dataset.filePanel;
    if (nestedPanel && panelToTab[nestedPanel]) return panelToTab[nestedPanel];
  }

  for (const node of Array.from(element.querySelectorAll<HTMLElement>("[id]"))) {
    if (targetToTab[node.id]) return targetToTab[node.id];
  }
  return headingTab(element);
}

function classifySections(root: HTMLElement) {
  for (const panel of Array.from(
    root.querySelectorAll<HTMLElement>("[data-file-panel]"),
  )) {
    const key = panel.dataset.filePanel || "";
    const tab = panelToTab[key];
    if (tab) panel.dataset.fileTab = tab;
  }

  for (const element of Array.from(root.children) as HTMLElement[]) {
    if (
      element.matches(
        ".dfSummary,.dfNavigation,.fileCommandBar,.dfTop,.studentHero,.smartAlertPanel,.notice,.studentFileOperations,.studentFileTabsHost",
      )
    ) {
      continue;
    }

    const directPanelTab = element.dataset.filePanel
      ? panelToTab[element.dataset.filePanel]
      : null;
    if (directPanelTab) {
      element.dataset.fileTab = directPanelTab;
      continue;
    }

    const children = Array.from(element.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );
    const childTabs = children
      .map((child) => ({ child, tab: tabForElement(child) }))
      .filter((item): item is { child: HTMLElement; tab: TabId } => Boolean(item.tab));
    const uniqueTabs = new Set(childTabs.map((item) => item.tab));

    if (childTabs.length > 0 && uniqueTabs.size > 0) {
      element.dataset.fileTabContainer = "true";
      for (const { child, tab } of childTabs) child.dataset.fileTab = tab;
      continue;
    }

    const tab = tabForElement(element);
    if (tab) element.dataset.fileTab = tab;
  }
}

function applyVisibility(root: HTMLElement, tab: TabId) {
  root.dataset.activeTab = tab;
  root.dataset.activeFileTab = tabToLegacyPanel[tab];

  for (const element of Array.from(
    root.querySelectorAll<HTMLElement>("[data-file-tab]"),
  )) {
    element.hidden = element.dataset.fileTab !== tab;
  }

  for (const container of Array.from(
    root.querySelectorAll<HTMLElement>("[data-file-tab-container]"),
  )) {
    const visibleChild = Array.from(
      container.querySelectorAll<HTMLElement>(":scope > [data-file-tab]"),
    ).some((child) => !child.hidden);
    container.hidden = !visibleChild;
  }
}

function articleCount(root: HTMLElement, selector: string) {
  const unified=selector==="#mesajlar"?root.querySelector("[data-unified-message-history]"):null;
  if(unified)return unified.querySelectorAll("article").length;
  return root.querySelectorAll(`${selector} article`).length;
}

function paymentStatusCount(root: HTMLElement) {
  const balance = root.querySelector<HTMLElement>("#odeme [data-open-balance]");
  return balance && Number(balance.dataset.openBalance) > 0 ? 1 : 0;
}

function readTabMeta(root: HTMLElement): TabMeta {
  const health = root.querySelector<HTMLElement>("#saglik");
  const healthReady = Boolean(
    health?.querySelector<HTMLInputElement>('input[name="health_declaration"]:checked') ||
      health?.querySelector<HTMLInputElement>('input[name="rules_accepted"]:checked') ||
      health?.querySelector<HTMLTextAreaElement>('textarea[name="health_note"]')?.value.trim(),
  );

  const registrationCount =
    root.querySelectorAll('[data-file-panel="registration"] .list article').length ||
    (root.querySelector("#kurs-kaydi") ? 1 : 0);

  return {
    "genel-bilgiler": { ready: Boolean(root.querySelector("#genel-bilgiler")) },
    "kurs-kaydi": {
      count: registrationCount,
      ready: Boolean(root.querySelector("#kurs-kaydi")),
    },
    odeme: { count: paymentStatusCount(root) },
    yoklama: { count: articleCount(root, "#yoklama") },
    "ders-hareketleri": { count: articleCount(root, "#ders-hareketleri") },
    saglik: { ready: healthReady },
    notlar: { count: articleCount(root, "#notlar") },
    mesajlar: { count: articleCount(root, "#mesajlar") },
    "islem-gecmisi": { count: articleCount(root, "#islem-gecmisi") },
  };
}

export default function StudentFileTabs() {
  const pathname = usePathname();
  const query = useSearchParams();
  const entryTab = query.get("bildirim") === "odeme" || ["history","collect"].includes(query.get("payment")||"") ? "odeme"
    : query.get("bildirim") === "yenileme" || query.get("renewalApproval") === "approved" ? "kurs-kaydi" : query.get("tab")==="yoklama" ? "yoklama" : query.get("tab")==="lessons" ? "ders-hareketleri" : query.get("noteId") ? "notlar" : "";
  const [activeTab, setActiveTab] = useState<TabId>("genel-bilgiler");
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [meta, setMeta] = useState<TabMeta>({});

  const sections = useRef<HTMLDialogElement>(null);
  const [filter,setFilter] = useState("");
  function activate(id:TabId) {
    sections.current?.close();
    setFilter("");
    const root=document.querySelector<HTMLElement>(".studentFilePage");
    if(!root)return;
    applyVisibility(root,id);
    setActiveTab(id);
    if(location.hash!=="#"+id) window.history.pushState({studentTab:true},"","#"+id);
    root.querySelector<HTMLElement>(".studentFileTabsHost")?.scrollIntoView({block:"start"});
  }
  const nav = useMemo(
    () => (
      <>
      <div className="dfStrip" role="navigation" aria-label="Öğrenci dosyası">
        {tabs.slice(0,3).map((t,i)=><button key={t.id} type="button" aria-current={activeTab===t.id?"page":undefined} onClick={()=>activate(t.id)}>{["Özet","Program","Ödeme"][i]}</button>)}
        <button type="button" aria-haspopup="dialog" aria-current={tabs.slice(3).some(t=>t.id===activeTab)?"page":undefined} onClick={()=>sections.current?.showModal()}>Tümü ﹀</button>
      </div>
      <dialog ref={sections} className="dfSheet" aria-label="Tüm bölümler" onClose={()=>setFilter("")}>
        <div className="dfHead"><strong>Tüm bölümler</strong><button type="button" aria-label="Kapat" onClick={()=>sections.current?.close()}>×</button></div>
        <input type="search" aria-label="Bölüm ara" placeholder="Bölüm ara" value={filter} onChange={e=>setFilter(e.target.value)}/>
      <nav className="studentFileTabs" aria-label="Öğrenci dosyası bölümleri">
        {tabs.map((tab,index) => {
          const Icon=[Icons.child,Icons.calendar,Icons.wallet,Icons.approval,Icons.clock,Icons.shield,Icons.note,Icons.message,Icons.clock,Icons.chart][index];
          const item = meta[tab.id];
          const hasCount = typeof item?.count === "number";
          const badge = hasCount
            ? String(item?.count ?? 0)
            : item?.ready
              ? "✓"
              : null;

          return (
            <button
              key={tab.id} hidden={!tab.label.toLocaleLowerCase("tr").includes(filter.trim().toLocaleLowerCase("tr"))}
              type="button"
              className={activeTab === tab.id ? "active" : ""}
              aria-current={activeTab === tab.id ? "page" : undefined}
              onClick={() => activate(tab.id)}
            >
              <Icon width={18} height={18}/><span>{tab.label}</span>
              {badge !== null ? (
                <em
                  className={
                    hasCount && Number(item?.count || 0) === 0 ? "empty" : "filled"
                  }
                >
                  {badge}
                </em>
              ) : null}
            </button>
          );
        })}
      </nav>
      {!tabs.some(t=>t.label.toLocaleLowerCase("tr").includes(filter.trim().toLocaleLowerCase("tr")))&&<p>Bölüm bulunamadı.</p>}
      </dialog></>
    ),
    [activeTab, meta,filter],
  );

  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".studentFilePage");
    if (!root) return;

    classifySections(root);
    root.classList.add("tabsReady");
    setMeta(readTabMeta(root));

    const portalHost = document.createElement("div");
    portalHost.className = "studentFileTabsHost";
    const alerts = root.querySelector(".fileCommandBar") || root.querySelector(".smartAlertPanel");
    if (alerts) alerts.insertAdjacentElement("beforebegin", portalHost);
    else root.querySelector(".studentHero")?.insertAdjacentElement("afterend", portalHost);
    if (!portalHost.parentElement) root.prepend(portalHost);
    setHost(portalHost);

    const observer = new MutationObserver(() => setMeta(readTabMeta(root)));
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: ["checked"],
    });

    const applyTab = (tab: TabId, scrollTarget?: string) => {
      setActiveTab(tab);
      applyVisibility(root, tab);
      setMeta(readTabMeta(root));
      if (scrollTarget) {
        document.getElementById(scrollTarget)?.scrollIntoView({behavior:"instant",block:"start"});
      }
    };

    const syncFromHash = () => {
      if(window.location.hash==="#islemler"){applyTab(tabForHash(root.dataset.activeTab || entryTab));return;}
      const target = window.location.hash.replace(/^#/, "") || entryTab || (query.get("tab") && targetToTab[query.get("tab")!] ? query.get("tab")! : "");
      if(target==="gelisim-notu"){
        applyTab("notlar","notlar");
        const form=root.querySelector<HTMLFormElement>("#notlar form.noteForm");
        if(form && !form.querySelector("textarea")?.value){
          const select=form.querySelector("select");
          if(select)select.value="coach";
          form.querySelector("textarea")?.focus({preventScroll:true});
        }
        return;
      }
      applyTab(tabForHash(target), target === "tum-bilgiler" ? "genel-bilgiler" : target || undefined);
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);

    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", syncFromHash);
      root.classList.remove("tabsReady");
      delete root.dataset.activeTab;
      for (const element of Array.from(
        root.querySelectorAll<HTMLElement>("[data-file-tab],[data-file-tab-container]"),
      )) {
        element.hidden = false;
        delete element.dataset.fileTab;
        delete element.dataset.fileTabContainer;
      }
      portalHost.remove();
      setHost(null);
    };
  }, [pathname, entryTab,query]);

  return host ? createPortal(nav, host) : null;
}

