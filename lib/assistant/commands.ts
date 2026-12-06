export const normalizeAssistantText = (text: string) => text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");

export function assistantCommand(text: string) {
  const normalized = normalizeAssistantText(text);
  const amountText = normalized.match(/(?:^|\s)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[,.]\d{1,2})?)\s*(?:tl\b|₺)/)?.[1];
  const amount = amountText ? Number(/\.\d{3}/.test(amountText) ? amountText.replaceAll(".", "").replace(",", ".") : amountText.replace(",", ".")) : undefined;
  const paymentMethod = /\b(nakit|elden)\b/.test(normalized) ? "cash" : /\bkart/.test(normalized) ? "card"
    : /\bhavale/.test(normalized) ? "bank_transfer" : /\beft\b/.test(normalized) ? "eft" : "";
  const date = normalized.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const time = normalized.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/)?.[0];
  const absence = /geleme(?:yece|yeceg|dig|di)|katilama(?:y|d)|derse gelmeyecek/.test(normalized);
  const reminder = /\b(?:hatirlat|hatirlatma (?:ekle|kur|kaydet|olustur)|bildirim kur)\b/.test(normalized);
  const send = /(?:whatsapp|mesaj)\w*(?:[’']\w+)?\s+(?:gonder|yolla)/.test(normalized);
  const kind = (/\b(?:yoklama\w* (?:al|kaydet|isle)|(?:geldi|katildi|gelmedi|katilmadi)(?:ler|lar)?)\b/.test(normalized) && !/\b(?:nasil|nerede|gorunmuyor|mi|mu|odeme\w*)\b/.test(normalized)) ? "attendance"
    : /\b(?:kay[ıi]t\w*\s+)?dondur\b/.test(normalized) ? "freeze"
    : /\bodeme\w*\b/.test(normalized) && (amount !== undefined || /\b(isle|alindi|kaydet)\b/.test(normalized)) ? "payment"
    : /\b(?:yeni|son|on) kayit\w* (?:goster|listele|ac)\b/.test(normalized) ? "registrations"
    : absence || /\bnot\w* (?:al|ekle|kaydet)\b/.test(normalized) ? "note"
    : reminder ? "reminder" : send ? "message" : "guide";
  return { kind, amount, paymentMethod, date, time, absence, reminder } as const;
}

export function assistantReminderInput(date?: string, time?: string, text = "", now = new Date()) {
  if (!time) return "";
  const local = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const normalized = normalizeAssistantText(text);
  if (!date && /\byarin\b/.test(normalized)) local.setUTCDate(local.getUTCDate() + 1);
  return date || /\b(?:bugun|yarin)\b/.test(normalized) ? `${date || local.toISOString().slice(0, 10)}T${time}` : "";
}

const screens = [
  ["ön kayıt formu", "/on-kayit", "Yeni Ön Kayıt"],
  ["ön kayıt", "/on-kayitlar", "Ön Kayıt Merkezi"],
  ["kesin kayıt", "/kesin-kayit-merkezi", "Kesin Kayıt Merkezi"],
  ["kayıt yenileme", "/kayit-yenilemeleri", "Kayıt Yenileme Merkezi"],
  ["başlayacak kursiyer", "/baslayacak-kursiyerler", "Başlayacak Kursiyerler"],
  ["pasif merkezi|pasif öğrenci", "/ogrenciler/pasif-merkezi", "Pasif Merkezi"],
  ["öğrenci|kursiyer", "/ogrenciler", "Öğrenci Merkezi"],
  ["veli talep", "/veli-talepleri", "Veli Talepleri"],
  ["deneme dersi|deneme ders", "/deneme-dersleri", "Deneme Dersleri"],
  ["eğitmen atama", "/operasyon-plani?atama=1", "Eğitmen Atamaları"],
  ["operasyon plan", "/operasyon-plani", "Operasyon Planı"],
  ["ders iptal", "/ders-operasyonlari", "Ders İptali ve Telafi"],
  ["ders program", "/ders-programi", "Ders Programı"],
  ["yoklama", "/yoklama", "Yoklama"],
  ["telafi", "/telafi-yonetimi", "Telafi Yönetimi"],
  ["onay", "/onay-merkezi", "Onay Merkezi"],
  ["bildirim", "/bildirimler", "Bildirim Merkezi"],
  ["hatırlatma|notlar", "/notlar", "Notlar"],
  ["hazır mesaj|mesaj merkez", "/hazir-mesajlar", "Hazır Mesajlar"],
  ["fatura", "/fatura-merkezi", "Fatura Merkezi"],
  ["ödeme", "/odemeler", "Ödeme Merkezi"],
  ["kasa", "/kasa", "Günlük Kasa"],
  ["grup", "/gruplar", "Gruplar"],
  ["şube", "/subeler", "Şubeler"],
  ["rapor", "/raporlar", "Raporlar"],
  ["yoklama geçmiş", "/yoklama/gecmis", "Yoklama Geçmişi"],
  ["aylık yoklama", "/yoklama/aylik", "Aylık Yoklama"],
  ["personel puantaj|puantaj", "/personel-puantaj", "Personel Puantajı"],
  ["tesis sezon|sezon yönetim", "/tesis-sezon-yonetimi", "Tesis ve Sezon Yönetimi"],
  ["kullanıcı|yetkiler", "/kullanicilar-ve-yetkiler", "Kullanıcılar ve Yetkiler"],
  ["işlem geçmiş|denetim", "/denetim-merkezi", "Denetim Merkezi"],
  ["öğrenci gelişim|gelişim rapor", "/gelisim", "Gelişim Raporları"],
  ["kayıt karar", "/kayit-kararlari", "Kayıt Kararları"],
  ["güvenli ödeme|ödeme belge", "/odeme-bilgileri/belgeler", "Güvenli Ödeme Talepleri"],
  ["banka hareket|dekont|vakıfbank excel", "/fatura-merkezi/banka", "Banka Hareketleri"],
  ["paket", "/paketler", "Paket Yönetimi"],
  ["veli", "/veliler", "Veli Merkezi"],
  ["duyuru", "/duyurular", "Duyurular"],
  ["uyarı", "/uyarilar", "Uyarılar"],
  ["memnuniyet|anket", "/memnuniyet-anketleri", "Memnuniyet Anketleri"],
  ["ayar", "/ayarlar", "Ayarlar"],
] as const;

export function assistantScreen(text: string) {
  const normalized = normalizeAssistantText(text);
  if (!/\b(?:ac|goster|git|gotur)\b/.test(normalized)) return undefined;
  const screen = screens.flatMap(item => normalizeAssistantText(item[0]).split("|")
    .filter(term => new RegExp(`\\b${term}`).test(normalized)).map(term => ({ item, score: term.length })))
    .sort((a, b) => b.score - a.score)[0]?.item;
  return screen ? { href: screen[1], name: screen[2] } : undefined;
}
