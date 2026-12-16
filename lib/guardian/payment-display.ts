export function paymentMethodLabel(
  method?: string | null
) {
  switch (method) {
    case "cash":
      return "Nakit";

    case "credit_card":
    case "card":
      return "Kart";

    case "bank_transfer":
      return "Havale";

    case "eft":
      return "EFT";

    case "other":
      return "Diğer";

    default:
      return method || "—";
  }
}

export function cashStatusLabel(
  status?: string | null
) {
  switch (status) {
    case "with_staff":
      return "Personelde";

    case "handoff_pending":
      return "Teslim Onayı Bekliyor";

    case "main_cash_confirmed":
      return "Ana Kasaya Teslim";

    default:
      return status || "—";
  }
}
