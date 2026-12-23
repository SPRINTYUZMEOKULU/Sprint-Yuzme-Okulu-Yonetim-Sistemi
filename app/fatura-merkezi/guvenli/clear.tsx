"use client";
import {useState} from "react";
import {clearPeriod} from "./period-action";
export default function ClearPeriod(){
 const [info,setInfo]=useState("");
 return <details><summary>Dönem kontrolü</summary>
 <p>Her gün 04.15’te önceki günler kontrol edilir. Açık işlem varsa liste korunur. Yalnızca gönderilmiş ve GİB kabulü doğrulanmış belgelerle tamamlanan dönem arşivlenir.</p>
 <form action={async()=>{try{setInfo(await clearPeriod())}catch{setInfo("Kontrol tamamlanamadı.")}}}><button type="submit">Kontrol et ve uygunsa arşivle</button></form>
 <p role="status">{info}</p></details>
}
