"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const supported = /^\/(ogrenciler|yoklama|telafi-yonetimi|gelisim|fatura-merkezi|hazir-mesajlar|veli-paneli|veli-devam|veli-gelisim)(\/|$)/;

export default function AssistantHelpLink() {
  const pathname = usePathname();
  if (!supported.test(pathname)) return null;

  return <Link href={{ pathname: "/yapay-zeka", query: { ekran: pathname } }} style={{
    display: "table", margin: "12px auto 30px", minHeight: 44, padding: "12px 16px",
    borderRadius: 12, background: "#e8f4fa", color: "#104b69", fontWeight: 700,
  }}>Bu ekranla ilgili yardım al</Link>;
}
