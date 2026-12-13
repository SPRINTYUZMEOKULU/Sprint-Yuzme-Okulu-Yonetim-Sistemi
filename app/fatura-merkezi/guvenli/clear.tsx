"use client";
import { clearPeriod } from "./period-action";
export default function ClearPeriod() {
  return <form action={clearPeriod} onSubmit={event=>{
    if(!window.confirm("Mevcut talepler aktif listeden ve Excel çıktısından kaldırılsın mı? Makbuz ve tahsilat kayıtları korunur.")) event.preventDefault();
  }}><button type="submit">Temizle</button></form>;
}
