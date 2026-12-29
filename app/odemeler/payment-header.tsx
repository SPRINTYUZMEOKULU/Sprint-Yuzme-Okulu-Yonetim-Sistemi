"use client";

import { useEffect, useRef, useState } from "react";
import FinanceQuickNav from "@/app/components/finance-quick-nav";

export default function PaymentHeader() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="paymentTop" ref={root}>
      <h1>Ödeme Merkezi</h1>
      <button type="button" ref={trigger} aria-expanded={open} aria-controls="paymentLinks" onClick={() => setOpen(value => !value)}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          {[1,11].map(x => [1,11].map(y => <rect key={x+"-"+y} x={x} y={y} width="7" height="7" rx="1.5"/>))}
        </svg>
        Menüler
      </button>
      <div id="paymentLinks" hidden={!open} onClick={event => {
        if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
      }}>
        <FinanceQuickNav />
      </div>
      <style jsx global>{`
        .paymentTop{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 12px;border-left:5px solid #ff902c;border-radius:16px;background:linear-gradient(110deg,#0b2653,#105494);margin-bottom:16px}
        .paymentTop>h1{margin:0;color:white;font-size:clamp(16px,4.8vw,22px);line-height:1.2;letter-spacing:-.4px}
        .paymentTop>button{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border:1px solid #ffffff80;border-radius:11px;background:#ffffff18;color:white;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer}
        .paymentTop>button:after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
        .paymentTop>button[aria-expanded=true]:after{transform:translateY(2px) rotate(225deg)}
        #paymentLinks{position:absolute;top:calc(100% + 8px);right:0;width:min(400px,100%);z-index:40;max-height:55vh;overflow:auto;border-radius:16px;background:white;box-shadow:0 10px 30px #102e5426}
        #paymentLinks .financeQuickNav{display:block;padding:0;margin:0;border-radius:16px;overflow:hidden}
        #paymentLinks .financeQuickLink{flex-direction:row;justify-content:flex-start;gap:12px;min-height:48px;padding:7px 16px;border:0;border-bottom:1px solid #e3ebf5;border-radius:0;box-shadow:none;font-size:15px;transform:none}
        #paymentLinks .financeQuickIcon{flex-basis:24px;height:24px;background:none;color:inherit}
        #paymentLinks .financeQuickLink:is(.active,:hover,:focus-visible){background:#e2efff;color:#103969!important}
        #paymentLinks .active:after{content:"✓";margin-left:auto;color:#1268da;font-size:20px}
        @media(max-width:360px){.paymentTop>button{padding:0 8px}.paymentTop>button svg{display:none}}
      `}</style>
    </div>
  );
}
