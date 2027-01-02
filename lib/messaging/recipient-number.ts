// Turkish mobile numbers can be entered with local, international or 00 prefixes.
export function recipientNumber(input:unknown){
  const raw=String(input??"").trim();
  if(!/^\+?[\d\s().-]+$/.test(raw))return "";
  let n=raw.replace(/\D/g,"");
  if (n.startsWith("00"))n=n.slice(2);
  else if(n.startsWith("0"))n="90"+n.slice(1);
  else if(n.length===10 && !raw.startsWith("+"))n="90"+n;
  if(n.startsWith("9005")&&n.length===13)n="90"+n.slice(3);
  return n.startsWith("90")?(/^905\d{9}$/.test(n)?n:""):(/^[1-9]\d{9,14}$/.test(n)?n:"");
}
