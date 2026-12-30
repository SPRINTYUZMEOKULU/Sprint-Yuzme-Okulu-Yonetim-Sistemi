type Student = {id:string; status:string|null; enrollment_id:string|null; remaining_payment:number; first_name:string; last_name:string};
type Obligation = {student_id:string; enrollment_id:string|null; status:string; obligation_type:string; amount:number|string; paid_amount:number|string|null};
const cents=(n:number|string|null)=>Math.round(Number(n??0)*100);
export function reconcile(students:Student[], ledger:Obligation[]) {
  const rows=students.filter(s=>s.status==="active").map(s=>({
    id:s.id,name:(s.first_name+" "+s.last_name).trim(),period:s.enrollment_id,
    balance:cents(s.remaining_payment),current:0,other:0,extra:0
  }));
  const byId=new Map(rows.map(r=>[r.id,r]));
  for(const item of ledger){
    if(item.status!=="open" && item.status!=="partially_paid") continue;
    const row=byId.get(item.student_id);
    if(!row) continue;
    const amount=Math.max(0,cents(item.amount)-cents(item.paid_amount));
    if(item.obligation_type!=="installment") row.extra+=amount;
    else if(row.period && item.enrollment_id===row.period) row.current+=amount;
    else row.other+=amount;
  }
  const total=(key:"balance"|"current"|"other"|"extra")=>rows.reduce((sum,r)=>sum+r[key],0);
  const current=total("current"),other=total("other"),extra=total("extra");
  return {balance:total("balance"),current,other,extra,ledger:current+other+extra,
    differences:rows.filter(r=>r.current!==r.balance),
    details:rows.filter(r=>r.current!==r.balance||r.other||r.extra)};
}
