export const fieldExamples: Record<string, [label: string, example: string]> = {
  antrenman_tarihi: ["Kara antrenmanı tarihi", "03.01.2027"],
  antrenman_saati: ["Buluşma saati", "18:00"],
  bulusma_yeri: ["Havuz ve buluşma yeri", "Alt kat spor salonu"],
  ogrenci_adi: ["Öğrenci adı", "Ece Yılmaz"],
  sube: ["Şube", "Muratpaşa"],
  grup: ["Grup", "Başlangıç"],
  program: ["Ders programı", "Salı ve Perşembe 19.00"],
  kalan_odeme: ["Kalan ödeme", "4.000 TL"],
  vade_tarihi: ["Son ödeme tarihi", "10.12.2026"],
  normal_bitis_tarihi: ["Normal paket bitişi", "12.12.2026"],
  bitis_tarihi: ["Planlanan bitiş", "19.12.2026"],
  telafi_bitis_tarihi: ["Son planlanan telafi tarihi", "19.12.2026"],
  telafi_tarihi: ["Telafi dersi tarihi", "19.12.2026"],
  telafi_grubu: ["Telafi grubu", "Başlangıç"],
  telafi_saati: ["Telafi saati", "19.00"],
};

export function templateFields(body: string) {
  return [...new Set(Array.from(body.matchAll(/\{\{?([a-zA-Z0-9_]+)\}\}?/g), match => match[1]))];
}

export const compensationDateFields = ["normal_bitis_tarihi", "bitis_tarihi", "telafi_bitis_tarihi"];

export function editableFields(key: string, body: string) {
  const extra = key === "compensation" ? compensationDateFields
    : key === "registration_renewed" ? ["program", "ders_sayisi"] : [];
  return [...new Set([...templateFields(body), ...extra])];
}
