import { isEsmmReportAccepted } from "@/lib/invoicing/esmm-report-status";

const reportLabels = new Map([
  ["WaitingForSending", "GİB'e gönderim bekliyor"],
  ["Sending", "GİB'e gönderiliyor"],
  ["ErrorOccuredAtGIB", "GİB raporunda hata oluştu"],
]);

export function esmmReportLabel(status: string) {
  if (isEsmmReportAccepted(status)) return "GİB raporu kabul edildi";
  return reportLabels.get(status) ?? "Bilinmeyen rapor durumu";
}
