type Contact = { guardian_phone?: string | null; phone?: string | null };

export function readyAudience(student?: Contact) {
  if (student?.guardian_phone?.match(/\d/)) return "Veli";
  if (student?.phone?.match(/\d/)) return "Kursiyer";
  return "Belirsiz";
}

const greeting = /^(?:merhaba|(?:değerli|sayın|sevgili)\s+(?:velimiz|velilerimiz|öğrencimiz|öğrencilerimiz|kursiyerimiz|kursiyerlerimiz|sporcumuz|sporcularımız)(?: ve (?:sevgili )?sporcularımız)?)\s*[,!.:]?$/iu;
const school = /^spr[iİı]nt yüzme okulu$/iu;

export function readyText(text: string, audience: ReturnType<typeof readyAudience>) {
  const salutation = audience === "Veli" ? "Değerli Velimiz," :
    audience === "Kursiyer" ? "Değerli Kursiyerimiz," : "Merhaba,";
  let greeted = false;
  let branded = false;
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    const plain = line.replace(/[*_]/g, "").trim().toLocaleLowerCase("tr-TR");
    const comma = line.indexOf(",");
    const prefix = line.slice(0, comma + 1).replace(/[*_]/g, "").trim().toLocaleLowerCase("tr-TR");
    if (greeting.test(plain) || greeting.test(prefix)) {
      if (!greeted) lines.push(salutation);
      if (!greeting.test(plain)) lines.push(line.slice(comma + 1).trim());
      greeted = true;
      continue;
    }
    if (branded && school.test(plain)) continue;
    if (plain.includes("sprint yüzme okulu")) branded = true;
    lines.push(line);
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function brokenMessage(text: string) {
  return /[\uFFFD\uD800-\uDFFF]/u.test(text);
}

type Person=Contact & {guardian_name?:string|null;first_name?:string|null;last_name?:string|null};
export function contactName(raw?:string|null){
 const name=(raw||"").trim().replace(/\s+/g," ");
 if(!/^[\p{L}\p{M}][\p{L}\p{M} .’'-]{1,89}$/u.test(name)||/^(yok|bilinmiyor|belirsiz|veli|velimiz|anne|baba|isimsiz|tanımsız|test|null|undefined|ad soyad)$/iu.test(name))return "";
 return name.toLocaleLowerCase("tr-TR").replace(/(^|[\s-])\p{L}/gu,s=>s.toLocaleUpperCase("tr-TR"));
}
export function participant(s:Person){
 return contactName([s.first_name,s.last_name].filter(Boolean).join(" "));
}
export function guardianName(s:Person){
 const n=contactName(s.guardian_name);
 return n===participant(s)?"":n;
}
export function addressedMessage(raw:string,s:Person,role: ReturnType<typeof readyAudience> = readyAudience(s),children?:string[]){
 const name=role==="Veli"?guardianName(s):role==="Kursiyer"?participant(s):"";
 const title=role==="Veli"?"Velimiz":"Kursiyerimiz";
 const hello=role==="Belirsiz"?"Merhaba,":"Sayın "+title+(name?" "+name:"")+",";
 let body=readyText(raw.replace(/^(?:sayın|değerli|sevgili)\s+(?:velimiz|kursiyerimiz|öğrencimiz)\s+[\p{L} .’'-]+,/gimu,"Sayın Velimiz,"),role);
 const child=participant(s);
 if(role==="Kursiyer"){
   const original=[s.first_name,s.last_name].filter(Boolean).join(" ").trim();
   if(original)for(const token of ["*"+original+"* ",original+" "]){
     for(const [a,b] of [
       ["öğrencimizin kaydı ","Kaydınız "],["öğrencimizin mevcut yüzme programında","Mevcut yüzme programınızda"],
       ["öğrencimizin kayıt durumuyla","Kayıt durumunuzla"],["öğrencimiz için telafi dersi","Telafi dersiniz"],
       ["öğrencimizin ödeme durumuna","Ödeme durumunuza"],["öğrencimizin paketinde","Paketinizde"],
       ["öğrencimizin mevcut paketindeki ders hakları","Mevcut paketinizdeki ders haklarınız"],
       ["öğrencimizin güncel yüzme programı","Güncel yüzme programınız"],["öğrencimizin yüzme programı","Yüzme programınız"],
       ["öğrencimizin güncel ders programı","Güncel ders programınız"],["öğrencimiz için ","Size "],
       ["isimli öğrencimizin ders programı","Ders programınız"],["öğrencimizin ",""]
     ])body=body.split(token+a).join(b);
   }
   body=body.replaceAll("katılım sağlayamadığı görülmektedir","katılım sağlayamadığınız görülmektedir").replaceAll("seansına ilişkin","seansınıza ilişkin").replaceAll("Çocuğunuzun ders tarihlerini, yoklama durumunu, kalan haklarını ve ödeme bilgilerini","Ders tarihlerinizi, yoklama durumunuzu, kalan haklarınızı ve ödeme bilgilerinizi").replaceAll("veli hesabınıza","kursiyer hesabınıza").replaceAll("veli paneli","kursiyer paneli");
 }
 const names=(children??[child]).filter(Boolean);
 const original=[s.first_name,s.last_name].filter(Boolean).join(" ").trim();
 const addNames=role==="Veli"&&names.length>0&&(names.length>1||!original||!body.toLocaleLowerCase("tr-TR").includes(original.toLocaleLowerCase("tr-TR")));
 const line=hello+(addNames?"\n\n"+(names.length===1?"Öğrencimiz":"Öğrencilerimiz")+" · *"+names.join(" ve ")+"*":"");
 if(names.length>1)body=body.replaceAll("Çocuğunuzun","Çocuklarınızın").replaceAll("çocuğunuzun","çocuklarınızın");
 const sal=/^(?:Değerli (?:Velimiz|Kursiyerimiz)|Merhaba),$/m;
 return sal.test(body)?body.replace(sal,()=>line):line+"\n\n"+body;
}

export function recipientName(s: Person) {
  const role = readyAudience(s);
  return role === "Veli" ? guardianName(s) : role === "Kursiyer" ? participant(s) : "";
}

// Keep a shared announcement intact. Replace the template greeting once, even
// when it follows the school banner or shares a line with the opening sentence.
export function nameOnlyMessage(raw: string, s: Person) {
  const name = recipientName(s);
  const hello = name ? "Sayın " + name + "," : "Merhaba,";
  const lines = raw.trim().split(/\r?\n/);
  const start = lines.findIndex(line => line.trim() && !/^\s*[*_]*spr[iİı]nt yüzme okulu/iu.test(line));
  if (start >= 0) {
    const first = lines[start];
    const match = first.match(/^\s*[*_]*(?:(?:sayın|değerli|sevgili)\s+(?:velimiz|velilerimiz|kursiyerimiz|kursiyerlerimiz|öğrencimiz|öğrencilerimiz|sporcumuz|sporcularımız)(?:\s+ve\s+(?:sevgili\s+)?sporcularımız)?|merhaba|(?:sayın|merhaba|sevgili|değerli)\s+[\p{L} .’'-]+(?=,))[*_]*\s*(?:[,!:][*_]*\s*|$)/iu);
    if (match) {
      const rest = first.slice(match[0].length);
      lines[start] = hello + (rest ? "\n\n" + rest : "");
    } else lines.splice(start, 0, hello, "");
  } else lines.push(hello);
  return lines.join("\n").trim();
}
