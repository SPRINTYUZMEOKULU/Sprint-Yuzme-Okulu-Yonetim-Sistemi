// Correct only an obsolete registration wrapper. Keep real registrations intact.
const wrapper = /^\s*[*_]*SPR[İI]NT YÜZME OKULU\s*\|\s*KAYIT BİLGİLENDİRMESİ[*_]*[ \t]*\r?\n\s*/u;

export function announcementSubject(body:string) {
  const lines = body.replace(wrapper,"").split(/\r?\n/,10);
  for (const line of lines) {
    const heading = line.trim().replace(/^[*_]+|[*_]+$/g,"").trim();
    if (!heading || /^(?:SPR[İI]NT YÜZME OKULU$|Sayın |Değerli |Merhaba[,!])/u.test(heading)) continue;
    if (heading.length <= 100 && !/[{}]/.test(heading) && /duyuru(?:su)?[.!]?$/u.test(heading.toLocaleLowerCase("tr"))) return heading;
    break;
  }
  return "";
}

export function portalMessage(title:string,body:string) {
  if (title !== "Kayıt Tamamlandı" || /kaydı başarıyla tamamlan|kaydınız tamamlan/iu.test(body)) return {title,body};
  const subject = announcementSubject(body);
  return subject ? {title:subject,body:body.replace(wrapper,"")} : {title,body};
}

export function draftMessage(key:string,title:string,body:string,template:string) {
  const subject=announcementSubject(body);
  if (key==="general") return {title:subject||title,body};
  if (key!=="registration" || body===template || /kaydı başarıyla tamamlan|kaydınız tamamlan/iu.test(body)) return {title,body};
  if (subject) return {title:subject,body:body.replace(wrapper,"")};
  const first=template.trim().split(/\r?\n/)[0];
  if (first && body.trim().startsWith(first) && (!wrapper.test(body) || body.includes("{ogrenci_adi}"))) return {title,body};
  return {title:"Genel Duyuru",body:body.replace(wrapper,"")};
}
