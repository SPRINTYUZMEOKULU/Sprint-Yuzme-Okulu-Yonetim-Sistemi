export type Guide = {
  title: string;
  terms: string;
  steps: string[];
  href: string;
  action: string;
};

const guides: Guide[] = [
  { title: "Yoklama ve seans kontrolü", terms: "yoklama ders seans görünmüyor eğitmen öğrenci kayıt yenilendi", steps: ["Seçili tarihi, şubeyi ve seansı doğrulayın.", "Öğrencinin seçili ders gününü ve kayıt dönemi başlangıcını kontrol edin.", "Eksikse ilgili seansın eğitmen atamasını ve yoklama durumunu karşılaştırın."], href: "/yoklama", action: "Yoklamayı aç" },
  { title: "Kayıt dönemi ve kalan ders", terms: "kayıt yenileme yenilendi aktif bitmiş borç öğrenci dönem kalan ders", steps: ["Öğrenci dosyasındaki aktif ve varsa ileri tarihli kayıt dönemini açın.", "Başlangıç tarihini ve öğrencinin seçili ders günlerini karşılaştırın.", "Ödemenin hangi kayıt dönemine işlendiğini Ödeme Merkezi’nde kontrol edin."], href: "/ogrenciler", action: "Öğrenci Merkezi’ni aç" },
  { title: "Telafi sayısı ve bitiş tarihi", terms: "telafi sayısı yanlış bitiş iptal dönem", steps: ["Telafi Yönetimi’nde öğrencinin ilgili dönemini bulun.", "Planlanan ve kullanılmış telafileri karşılaştırın.", "Dönemi ve bitiş tarihini kontrol edin."], href: "/telafi-yonetimi", action: "Telafi Yönetimi’ni aç" },
  { title: "Banka hareketi ve belge eşleştirmesi", terms: "dekont excel vakıfbank banka belge e-smm fatura makbuz ödeme", steps: ["VakıfBank Excel listesini Banka Hareketleri ekranına yükleyin.", "İnceleme Bekleyen bölümünde tutarı, göndericiyi ve işlem referansını karşılaştırın.", "Doğrulanan hareketi ilgili öğrenci ve belge talebiyle eşleştirin."], href: "/fatura-merkezi/banka", action: "Banka Hareketleri’ni aç" },
  { title: "Gelişim kaydı", terms: "antrenman gelişim seviye rapor gözlem antrenör", steps: ["Yoklama ekranındaki ilgili öğrenci için Gelişim Raporu’nu açın.", "Eğitmenin gözlediği becerileri ve sonraki ders hedefini kaydedin.", "Paylaşımı mevcut gelişim akışından tamamlayın."], href: "/yoklama", action: "Yoklamayı aç" },
  { title: "WhatsApp mesaj şablonları", terms: "mesaj whatsapp şablon hatırlatma gönder", steps: ["Hazır Mesajlar’da işlem türüne uygun şablonu seçin.", "Öğrenci, seans ve tarih alanlarını önizlemede kontrol edin."], href: "/hazir-mesajlar", action: "Hazır Mesajlar’ı aç" },
];
const guardianGuides: Guide[] = [
  { title: "Veli hesabı ve şifre", terms: "şifre parola giriş hesap telefon unuttum hata", steps: ["Veli Paneli’nde kayıtlı telefonunuzu kontrol edin.", "Şifre oluşturma veya yenileme adımları için giriş rehberini açın."], href: "/portal-rehberi", action: "Veli giriş rehberini aç" },
  { title: "Ders ve yoklama bilgisi", terms: "ders yoklama telafi kayıt kalan seans takvim", steps: ["Veli Paneli’nde ilgili kursiyeri seçin.", "Ders ve Katılım ekranında tarihleri ve yoklama durumunu karşılaştırın."], href: "/veli-devam", action: "Ders ve Katılım’ı aç" },
  { title: "Öğrenci gelişimi", terms: "gelişim seviye antrenman rapor", steps: ["Gelişim ekranında ilgili kursiyeri seçin.", "Paylaşılan raporları ve eğitmen değerlendirmelerini inceleyin."], href: "/veli-gelisim", action: "Gelişimi aç" },
];
const normalize = (value: string) => value.toLocaleLowerCase("tr-TR").normalize("NFD")
  .replace(/\p{M}/gu, "").replaceAll("ı", "i");
const tokenize = (value: string) => normalize(value).split(/[^a-z0-9]+/).filter(word => word.length > 2);
const generalTerms = new Set(["ders", "ogrenci", "kayit", "donem", "hata", "odeme", "antrenman", "gorunmuyor"]);

export function searchGuides(question: string, context: string, guardian: boolean, finance = true, canManageCompensation = true) {
  const words = tokenize(question);
  const allowed = guardian ? guardianGuides : guides.filter(guide => (finance || !guide.href.startsWith("/fatura-merkezi")) && (canManageCompensation || guide.href !== "/telafi-yonetimi"));
  return allowed.map(guide => {
    const score = [...new Set(tokenize(guide.terms))].reduce((total, term) => {
      const exact = words.includes(term);
      const suffixed = term.length >= 4 && words.some(word =>
        word.startsWith(term) && /^(?:[yiun]?(?:i|u|e|a|in|un|den|dan|de|da)|l[ae]r(?:i|in|da|de)?|[iu]n[iu]|m[iu]|si|su|im|um|miz|muz)$/.test(word.slice(term.length)));
      return total + (exact || suffixed ? (generalTerms.has(term) ? 1 : 4) : 0);
    }, 0);
    const contextual = context === guide.href || context.startsWith(guide.href + "/");
    return { guide, score: score + Number(contextual) };
  }).filter(result => result.score > 0).sort((a, b) => b.score - a.score).map(result => result.guide);
}
