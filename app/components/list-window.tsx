"use client";
import { useState } from "react";

const step = 24;
export function useListWindow<T extends {id: string}>(rows: readonly T[], restoredEnd?: number) {
  const [windowState, setWindowState] = useState({key:"", end:step});
  // Keep the complete filtered set for exports, totals and bulk actions.
  const key = JSON.stringify(rows.map(row => row.id));
  const end = Math.min(rows.length, windowState.key === key ? windowState.end : Math.max(step, restoredEnd ?? step));
  const remaining = rows.length - end;
  const amount = Math.min(step, remaining);
  const button = {minHeight:44, padding:"9px 16px", borderRadius:12, border:"1px solid #bfd7ed", background:"#fff",color:"#144d7a",fontWeight:700,cursor:"pointer"};
  return {
    rows:rows.slice(0,end),
    end,
    more:rows.length > step ? (
      <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"center",gap:12,padding:"18px 0"}}>
        <span role="status" style={{color:"#315677"}}>{end} / {rows.length} kayıt</span>
        {remaining > 0 && <button type="button" style={button} onClick={()=>setWindowState({key,end:end+amount})}>{amount} kayıt daha göster</button>}
        {remaining > step && <button type="button" style={button} onClick={()=>setWindowState({key,end:rows.length})}>Tümünü göster</button>}
      </div>
    ) : null
  };
}
