const paymentAmountFormat = new Intl.NumberFormat("tr-TR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPaymentAmount(amount: number) {
  return paymentAmountFormat.format(amount);
}

export function parsePaymentAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  let text = String(value ?? "").trim().replace(/^(?:TRY|TL|₺)\s*|\s*(?:TRY|TL|₺)$/gi, "");
  if (!text) return null;
  if (/^\(.+\)$/.test(text)) text = `-${text.slice(1,-1)}`;
  if (!/^[+-]?[\d.,]+$/.test(text)) return null;
  if (text.includes(",") && text.includes(".")) {
    if (text.lastIndexOf(",") > text.lastIndexOf(".")) {
      if (!/^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/.test(text)) return null;
      text = text.replace(/\./g, "").replace(",", ".");
    } else {
      if (!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{1,2}$/.test(text)) return null;
      text = text.replace(/,/g, "");
    }
  } else if (text.includes(",")) {
    if (!/^[+-]?\d+,\d{1,2}$/.test(text)) return null;
    text = text.replace(",", ".");
  } else if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  else if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && Math.abs(amount) < 1e10 ? Math.round(amount * 100) / 100 : null;
}
