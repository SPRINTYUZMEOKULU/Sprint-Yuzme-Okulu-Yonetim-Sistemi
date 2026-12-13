type Contact = { guardian_phone?: string | null; phone?: string | null };

export function readyAudience(student?: Contact) {
  if (student?.guardian_phone?.match(/\d/)) return "Veli";
  if (student?.phone?.match(/\d/)) return "Kursiyer";
  return "Belirsiz";
}

const greeting = /^(?:değerli|sayın|sevgili)\s+(?:velimiz|velilerimiz|öğrencimiz|öğrencilerimiz|kursiyerimiz|kursiyerlerimiz|sporcumuz|sporcularımız)(?: ve (?:sevgili )?sporcularımız)?\s*[,!.:]?$/iu;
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
