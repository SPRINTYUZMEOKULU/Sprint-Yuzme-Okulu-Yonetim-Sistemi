import "@/app/components/secondary-pages.css";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import UcretAyarlari from "../ucret-ayarlari";
import "./ucret-ayarlari.css";

export const dynamic = "force-dynamic";

export default async function UcretAyarlariPage() {
  await requireProfile(["owner", "admin", "branch_manager"]);

  return (
    <main className="payPage sprintSub">
      <section className="payShell">
        <header className="sprintSubHead">
      <Link href="/personel-puantaj">← Personel ve Puantaj</Link>
      <h1>Ücret Ayarları</h1>
      <p>Her personelin ücret modelini ayrı kaydedin.</p>
    </header>
        <UcretAyarlari />
      </section>
    </main>
  );
}
