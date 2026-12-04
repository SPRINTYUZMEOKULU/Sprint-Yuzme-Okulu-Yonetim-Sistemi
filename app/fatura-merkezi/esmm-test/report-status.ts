const reportLabels = new Map([
  ["WaitingForSending", "GİB'e gönderim bekliyor"],
  ["Sending", "GİB'e gönderiliyor"],
  ["ErrorOccuredAtGIB", "GİB raporunda hata oluştu"],
  ["GibRaporuKabulEtti", "GİB raporu kabul edildi"],
]);

export function esmmReportLabel(status: string) {
  return reportLabels.get(status) ?? "Bilinmeyen rapor durumu";
}
