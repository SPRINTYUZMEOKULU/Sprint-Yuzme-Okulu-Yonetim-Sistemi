"use client";

import { useEffect } from "react";

const PERSONEL_HREF = "/personel-puantaj";

function personIcon() {
  return `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="7" r="3"></circle>
      <path d="M5.5 20a6.5 6.5 0 0 1 13 0"></path>
      <path d="M18.5 8.5h3M20 7v3"></path>
    </svg>`;
}

function enhanceDashboardSidebar() {
  const nav = document.querySelector<HTMLElement>(".proSidebar .proNav");
  if (!nav || nav.querySelector('[data-personel-nav="1"]')) return;

  const group = document.createElement("div");
  group.className = "navGroup";
  group.dataset.personelNav = "1";
  group.innerHTML = `
    <p>PERSONEL</p>
    <a href="${PERSONEL_HREF}" class="proNavItem personelNavItem">
      ${personIcon()}
      <span>Personel &amp; Puantaj</span>
    </a>`;

  const groups = Array.from(nav.querySelectorAll<HTMLElement>(":scope > .navGroup"));
  const finance = groups.find((item) => item.querySelector(":scope > p")?.textContent?.trim() === "FİNANS");
  if (finance?.nextSibling) nav.insertBefore(group, finance.nextSibling);
  else nav.appendChild(group);
}


export default function PersonelNavEnhancer() {
  useEffect(() => {
    const apply = () => {
      enhanceDashboardSidebar();

    };

    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <style jsx global>{`
      .proSidebar .personelNavItem svg{width:20px;height:20px;flex:0 0 20px}
      .proSidebar .personelNavItem:active{transform:scale(.985)}

    `}</style>
  );
}
