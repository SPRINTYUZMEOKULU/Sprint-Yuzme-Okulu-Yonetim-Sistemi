"use client";

import { Children, useState, type ReactNode } from "react";
import Link from "next/link";

type Entry = { id: string; studentId: string | null; name: string };
export default function RequestSelection({rows, children}: {rows: Entry[]; children: ReactNode}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const cards = Children.toArray(children);
  const chosen = rows.filter(row => row.studentId && selected.includes(row.id));
  function toggle(id: string) {
    setSelected(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
    setReview(false);
  }
  return <>
    {rows.some(r=>r.studentId) && <div className="form-tools"><button type="button" className="form-send" onClick={()=>{setSelected(rows.filter(r=>r.studentId).map(r=>r.id));setReview(true)}}>Uygun kayıtları seç ({rows.filter(r=>r.studentId).length})</button></div>}
    {rows.map((row, index) => <div className="form-select-row" key={row.id}>
      <input type="checkbox" disabled={!row.studentId} checked={selected.includes(row.id)}
        aria-label={row.name + " kaydını seç"} onChange={() => toggle(row.id)}/>
      {cards[index]}
    </div>)}
    {chosen.length > 0 && <aside className="form-selected">
      <div><strong>{chosen.length} kayıt seçildi</strong>
        <button type="button" aria-expanded={review} onClick={() => setReview(!review)}>Seçilenlere bağlantı hazırla</button>
        <button type="button" onClick={() => {setSelected([]); setReview(false)}}>Seçimi kaldır</button>
      </div>
      {review && <ul>{chosen.map(row => <li key={row.id}><Link href={"/odeme-bilgileri?studentId=" + encodeURIComponent(row.studentId!)+"&requestId="+encodeURIComponent(row.id)} target="_blank" rel="noopener noreferrer">{row.name} · Bağlantıyı hazırla</Link></li>)}</ul>}
    </aside>}
  </>;
}
