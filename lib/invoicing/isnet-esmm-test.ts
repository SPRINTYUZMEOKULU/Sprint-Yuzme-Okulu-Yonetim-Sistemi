import "server-only";
import { XMLParser, XMLValidator } from "fast-xml-parser";

const liveEndpoint = "https://einvoiceservice.isnet.net.tr/InvoiceService/ServiceContract/InvoiceService.svc";
type Environment = "test" | "live";
export const ISNET_ESMM_TEST_URL =
  "https://einvoiceservicetest.isnet.net.tr/InvoiceService/ServiceContract/InvoiceService.svc";
const model = "http://schemas.datacontract.org/2004/07/EInvoice.Service.Model";
const dataModel = `${model}.DataModels`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class IsnetEsmmError extends Error {
  constructor(
    public readonly outcome: "not_sent" | "uncertain" | "rejected",
    message: string,
    public readonly documentIdentity?: { ettn: string; documentNumber: string },
  ) {
    super(message);
    this.name = "IsnetEsmmError";
  }
}
type Amount = string;
export type EsmmTestLine = {
  productName: string;
  productDescription: string;
  grossAmount: Amount;
  netAmount: Amount;
  payableAmount: Amount;
  stoppageTaxAmount: Amount;
  stoppageTaxRate: Amount;
  stoppageTaxableAmount: Amount;
  totalTaxAmount: Amount;
  vatTaxAmount: Amount;
  vatTaxRate: Amount;
  vatTaxableAmount: Amount;
  witholdingTaxAmount: Amount;
  witholdingTaxCode: string;
  witholdingTaxRate: Amount;
  witholdingTaxableAmount: Amount;
};
export type EsmmTestDraft = {
  // Use the same values for reconciliation after a timeout. Never generate a new identity to retry.
  ettn: string;
  externalDocumentNumber: string;
  documentNumber: string;
  documentDate: string;
  createdDate: string;
  note: string;
  receiver: {
    taxCode: string;
    name: string;
    address: string;
    city: string;
    town: string;
    taxOffice: string;
    email: string;
  };
  lines: EsmmTestLine[];
  grossAmount: Amount;
  payableAmount: Amount;
  totalAmount: Amount;
  totalCollectedVatAmount: Amount;
  totalStoppageAmount: Amount;
  totalTaxAmount: Amount;
  totalVatAmount: Amount;
  totalWitholdingAmount: Amount;
};
const escapeXml = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
function tag(name: string, value: string, prefix = "a") {
  return `<${prefix}:${name}>${escapeXml(value)}</${prefix}:${name}>`;
}
function text(value: unknown, label: string, max = 1000) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)
  )
    throw new IsnetEsmmError("not_sent", `${label} geçersiz.`);
  return value;
}
function identity(value: string) {
  if (!/^\d{10,11}$/.test(value))
    throw new IsnetEsmmError(
      "not_sent",
      "İşNet test firma VKN/TCKN bilgisi geçersiz.",
    );
  return value;
}
function cents(value: string) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value))
    throw new IsnetEsmmError(
      "not_sent",
      "Tutarlar nokta ayırıcıyla ve en fazla iki ondalıkla verilmelidir.",
    );
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
function validExternalCode(value: string, environment: Environment) {
  const prefix = environment === "live" ? "SPRINT-LIVE-" : "SPRINT-TEST-";
  return typeof value === "string" && value.startsWith(prefix) && uuid.test(value.slice(prefix.length));
}

function validateDraft(d: EsmmTestDraft, environment: Environment) {
  if (
    !uuid.test(d.ettn) ||
    !validExternalCode(d.externalDocumentNumber, environment)
  )
    throw new IsnetEsmmError(
      "not_sent",
      "Kalıcı test ETTN ve harici belge kodu zorunlu.",
    );
  if (d.documentNumber !== "" && !/^[A-Z0-9]{1,32}$/.test(d.documentNumber))
    throw new IsnetEsmmError(
      "not_sent",
      "Test firmasının yetkili makbuz serisi/numarası gerekli.",
    );
  for (const date of [d.createdDate, d.documentDate]) {
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+03:00$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(`${date.slice(0, 10)}T12:00:00Z`).toISOString().slice(0, 10) !==
        date.slice(0, 10)
    )
      throw new IsnetEsmmError(
        "not_sent",
        "Test belge ve oluşturulma tarihleri geçerli Türkiye saatiyle verilmelidir.",
      );
  }
  identity(d.receiver.taxCode);
  for (const [key, value] of Object.entries(d.receiver)) text(value, key);
  if (
    !d.receiver.name.trim() ||
    !d.receiver.address.trim() ||
    !d.receiver.city.trim() ||
    !d.receiver.town.trim()
  )
    throw new IsnetEsmmError("not_sent", "Test alıcısı adres bilgileri eksik.");
  if (!Array.isArray(d.lines) || !d.lines.length || d.lines.length > 50)
    throw new IsnetEsmmError("not_sent", "1–50 hizmet satırı gerekli.");
  const sum = (key: keyof EsmmTestLine) =>
    d.lines.reduce((n, line) => n + cents(line[key]), 0);
  for (const line of d.lines) {
    if (!text(line.productName, "Hizmet adı").trim())
      throw new IsnetEsmmError("not_sent", "Hizmet adı zorunlu.");
    text(line.productDescription, "Hizmet açıklaması");
    text(line.witholdingTaxCode, "Tevkifat kodu", 30);
    for (const key of Object.keys(line) as (keyof EsmmTestLine)[])
      if (
        !["productName", "productDescription", "witholdingTaxCode"].includes(
          key,
        )
      )
        cents(line[key]);
    if (
      [line.vatTaxRate, line.stoppageTaxRate, line.witholdingTaxRate].some(
        (rate) => cents(rate) > 10000,
      )
    )
      throw new IsnetEsmmError(
        "not_sent",
        "Vergi oranı 0–100 aralığında olmalıdır.",
      );
    // NetteFatura's 19 Nov 2026 schema error: tevkifatKodu='0' violates
    // the required three-digit XML pattern. With no withholding, omit
    // the optional code entirely instead of sending 0/blank as a code.
    const withholdingAmount = cents(line.witholdingTaxAmount);
    const withholdingRate = cents(line.witholdingTaxRate);
    const withholdingCode = line.witholdingTaxCode.trim();
    if (withholdingAmount === 0 && (withholdingRate !== 0 || withholdingCode !== "")) {
      throw new IsnetEsmmError("not_sent", "Tevkifat yoksa oran 0 ve kod boş olmalıdır.");
    }
    if (withholdingAmount > 0 && !/^\d{3}$/.test(withholdingCode)) {
      throw new IsnetEsmmError("not_sent", "Tevkifat varsa üç haneli geçerli tevkifat kodu zorunludur.");
    }
    if (
      cents(line.grossAmount) +
        cents(line.vatTaxAmount) -
        cents(line.stoppageTaxAmount) -
        cents(line.witholdingTaxAmount) !==
      cents(line.payableAmount)
    )
      throw new IsnetEsmmError(
        "not_sent",
        "Hizmet satırının tahsilat toplamı uyuşmuyor.",
      );
  }
  for (const [total, line] of [
    ["grossAmount", "grossAmount"],
    ["payableAmount", "payableAmount"],
    ["totalAmount", "netAmount"],
    ["totalStoppageAmount", "stoppageTaxAmount"],
    ["totalTaxAmount", "totalTaxAmount"],
    ["totalVatAmount", "vatTaxAmount"],
    ["totalWitholdingAmount", "witholdingTaxAmount"],
  ] as const)
    if (cents(d[total]) !== sum(line))
      throw new IsnetEsmmError(
        "not_sent",
        "Belge toplamları hizmet satırlarıyla uyuşmuyor.",
      );
  if (
    cents(d.totalCollectedVatAmount) !==
      cents(d.totalVatAmount) - cents(d.totalWitholdingAmount) ||
    cents(d.payableAmount) <= 0
  )
    throw new IsnetEsmmError(
      "not_sent",
      "Tahsil edilen KDV veya ödeme tutarı uyuşmuyor.",
    );
  text(d.note, "Not", 2000);
}
export function buildEsmmTestSend(companyTaxCode: string, d: EsmmTestDraft) {
  return buildSend(companyTaxCode, d, "test");
}

function buildSend(companyTaxCode: string, d: EsmmTestDraft, environment: Environment) {
  identity(companyTaxCode);
  validateDraft(d, environment);
  const lineXml = d.lines
    .map(
      (l) =>
        `<b:ESMMDetail>${[
          ["GrossAmount", l.grossAmount],
          ["NetAmount", l.netAmount],
          ["PayableAmount", l.payableAmount],
          ["ProductDescription", l.productDescription],
          ["ProductName", l.productName],
          ["StoppageTaxAmount", l.stoppageTaxAmount],
          ["StoppageTaxRate", l.stoppageTaxRate],
          ["StoppageTaxableAmount", l.stoppageTaxableAmount],
          ["TotalTaxAmount", l.totalTaxAmount],
          ["VatTaxAmount", l.vatTaxAmount],
          ["VatTaxRate", l.vatTaxRate],
          ["VatTaxableAmount", l.vatTaxableAmount],
          // İşNet omits line withholding fields when the amount is zero.
          ...(cents(l.witholdingTaxAmount) > 0
            ? [
                ["WitholdingTaxAmount", l.witholdingTaxAmount],
                ["WitholdingTaxCode", l.witholdingTaxCode.trim()],
                ["WitholdingTaxRate", l.witholdingTaxRate],
                ["WitholdingTaxableAmount", l.witholdingTaxableAmount],
              ]
            : []),
        ]
          .map(([k, v]) => tag(k, v, "b"))
          .join("")}</b:ESMMDetail>`,
    )
    .join("");
  // WCF DataContract field order and model/data-model namespaces follow the current WSDL.
  const receiver = `<b:Receiver><a:Address>${tag("BoulevardAveneuStreetName", d.receiver.address)}${tag("CityName", d.receiver.city)}${tag("EMail", d.receiver.email)}${tag("TaxOfficeName", d.receiver.taxOffice)}${tag("TownName", d.receiver.town)}</a:Address>${tag("ReceiverName", d.receiver.name)}${tag("ReceiverTaxCode", d.receiver.taxCode)}${tag("RecipientType", "NONE")}${tag("SendingType", "ELEKTRONIK")}</b:Receiver>`;
  return (
    tag("CompanyTaxCode", companyTaxCode) +
    `<a:ESMM xmlns:b="${dataModel}">${tag("CreatedDate", d.createdDate, "b")}${tag("CrossRate", "1", "b")}${tag("CurrencyCode", "TRY", "b")}<b:DetailList>${lineXml}</b:DetailList>${tag("DocumentDate", d.documentDate, "b")}${tag("DocumentNumber", d.documentNumber, "b")}${tag("ETTN", d.ettn, "b")}${tag("ExternalDocumentNumber", d.externalDocumentNumber, "b")}${tag("GrossAmount", d.grossAmount, "b")}${tag("Note", d.note, "b")}${tag("PayableAmount", d.payableAmount, "b")}${receiver}${tag("TotalAmount", d.totalAmount, "b")}${tag("TotalCollectedVatAmount", d.totalCollectedVatAmount, "b")}${tag("TotalStoppageAmount", d.totalStoppageAmount, "b")}${tag("TotalTaxAmount", d.totalTaxAmount, "b")}${tag("TotalVatAmount", d.totalVatAmount, "b")}${tag("TotalWitholdingAmount", d.totalWitholdingAmount, "b")}</a:ESMM>`
  );
}
export function buildEsmmTestSearch(
  companyTaxCode: string,
  externalDocumentNumber: string,
  includeFiles = false,
) {
  return buildSearch(companyTaxCode, externalDocumentNumber, includeFiles, "test");
}

function buildSearch(companyTaxCode: string, externalDocumentNumber: string, includeFiles: boolean, environment: Environment) {
  identity(companyTaxCode);
  if (!validExternalCode(externalDocumentNumber, environment))
    throw new IsnetEsmmError(
      "not_sent",
      "Test sorgusu kalıcı harici belge koduyla sınırlandırılmalıdır.",
    );
  return (
    tag("CompanyTaxCode", companyTaxCode) +
    tag("ExternalDocumentNumber", externalDocumentNumber) +
    `<a:PagingRequest>${tag("PageNumber", "1")}${tag("RecordsPerPage", "2")}</a:PagingRequest><a:ResultSet xmlns:b="${dataModel}">${tag("IsDetailsIncluded", "true", "b")}${tag("IsPDFIncluded", String(includeFiles), "b")}${tag("IsXMLIncluded", String(includeFiles), "b")}</a:ResultSet>`
  );
}
export function buildEsmmTestSearchByEttn(
  companyTaxCode: string,
  ettn: string,
  includeFiles = false,
) {
  identity(companyTaxCode);
  if (!uuid.test(ettn))
    throw new IsnetEsmmError("not_sent", "Geçerli test ETTN gerekli.");
  return (
    tag("CompanyTaxCode", companyTaxCode) +
    tag("Ettn", ettn) +
    `<a:PagingRequest>${tag("PageNumber", "1")}${tag("RecordsPerPage", "2")}</a:PagingRequest><a:ResultSet xmlns:b="${dataModel}">${tag("IsDetailsIncluded", "true", "b")}${tag("IsPDFIncluded", String(includeFiles), "b")}${tag("IsXMLIncluded", String(includeFiles), "b")}</a:ResultSet>`
  );
}
export function parseIsnetEsmmReply(
  xml: string,
  operation: "HealthCheck" | "SendESMM" | "SearchESMM",
): Record<string, any> {
  if (
    xml.length > 12_000_000 ||
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    XMLValidator.validate(xml) !== true
  )
    throw new IsnetEsmmError(
      "uncertain",
      "İşNet yanıtı doğrulanamadı. Yeniden belge göndermeden önce aynı harici kodla sorgulayın.",
    );
  const p = new XMLParser({
    removeNSPrefix: true,
    parseTagValue: false,
    ignoreAttributes: true,
    processEntities: false,
  });
  const envelope = p.parse(xml)?.Envelope;
  const body = envelope?.Body;
  if (body?.Fault)
    throw new IsnetEsmmError(
      "uncertain",
      "İşNet servis hatası döndürdü. Aynı harici kodla durum doğrulanmalı.",
    );
  const value = body?.[`${operation}Response`]?.[`${operation}Result`];
  if (operation === "HealthCheck" && value === "true") return { healthy: true };
  if (!value || typeof value !== "object")
    throw new IsnetEsmmError("uncertain", "İşNet işlem yanıtı eksik.");
  if (value.Result !== "Success")
    throw new IsnetEsmmError(
      "rejected",
      "İşNet işlemi kabul etmedi. Firma yetkisi ve servis yanıtı sağlayıcıyla kontrol edilmeli.",
    );
  return value;
}
class IsnetEsmmClient {
  constructor(
    private readonly environment: Environment,
    private readonly companyTaxCode: string,
    private readonly transport: typeof fetch = fetch,
  ) {
    identity(companyTaxCode);
  }
  private async call(
    operation: "HealthCheck" | "SendESMM" | "SearchESMM",
    request: string,
    beforeSend?: (body: string) => Promise<void>,
  ) {
    const inner =
      operation === "HealthCheck"
        ? ""
        : `<request xmlns:a="${model}" xmlns:i="http://www.w3.org/2001/XMLSchema-instance">${request}</request>`;
    const body = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><${operation} xmlns="http://tempuri.org/">${inner}</${operation}></s:Body></s:Envelope>`;
    await beforeSend?.(body);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await this.transport(this.environment === "live" ? liveEndpoint : ISNET_ESMM_TEST_URL, {
        method: "POST",
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          SOAPAction: `"http://tempuri.org/IInvoiceService/${operation}"`,
        },
        body,
        signal: controller.signal,
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok)
        throw new IsnetEsmmError(
          "uncertain",
          "İşNet HTTP yanıtı başarısız. Yeni makbuz göndermeden önce durum sorgulanmalı.",
        );
      const length = Number(response.headers.get("content-length") || 0);
      if (length > 12_000_000)
        throw new IsnetEsmmError(
          "uncertain",
          "İşNet yanıtı boyut sınırını aşıyor.",
        );
      return parseIsnetEsmmReply(await response.text(), operation);
    } catch (error) {
      if (error instanceof IsnetEsmmError) throw error;
      throw new IsnetEsmmError(
        "uncertain",
        "İşNet yanıtı alınamadı. Otomatik tekrar gönderimi yapılmadı; aynı harici kodla sorgulayın.",
      );
    } finally {
      clearTimeout(timer);
    }
  }
  health() {
    return this.call("HealthCheck", "");
  }
  async send(draft: EsmmTestDraft, beforeSend?: (body: string) => Promise<void>) {
    if (this.environment === "live" && !beforeSend) {
      throw new IsnetEsmmError("not_sent", "Canlı gönderim için kalıcı işlem kaydı gerekli.");
    }
    const result = await this.call(
      "SendESMM",
      buildSend(this.companyTaxCode, draft, this.environment),
      beforeSend,
    );
    if (
      result.Ettn !== draft.ettn ||
      !result.DocumentNumber ||
      result.ExternalESMMCode !== draft.externalDocumentNumber
    )
      throw new IsnetEsmmError(
        "uncertain",
        "Gönderim kimliği doğrulanamadı. Yeniden göndermeyin; aynı harici kod ve ETTN ile sorgulayın.",
        result.Ettn === draft.ettn &&
          typeof result.DocumentNumber === "string" &&
          result.DocumentNumber
          ? { ettn: result.Ettn, documentNumber: result.DocumentNumber }
          : undefined,
      );
    return {
      ettn: String(result.Ettn),
      documentNumber: String(result.DocumentNumber),
      externalCode: String(result.ExternalESMMCode),
    };
  }
  async searchByEttn(ettn: string, includeFiles = false) {
    const result = await this.call(
      "SearchESMM",
      buildEsmmTestSearchByEttn(this.companyTaxCode, ettn, includeFiles),
    );
    const raw = result.ESMM?.ESMM;
    const rows = Array.isArray(raw) ? raw : raw ? [raw] : [];
    if (rows.some((row: any) => row.ETTN !== ettn))
      throw new IsnetEsmmError(
        "uncertain",
        "İşNet sorgusu farklı bir ETTN döndürdü.",
      );
    return rows as Record<string, any>[];
  }
  async search(externalCode: string, includeFiles = false) {
    const result = await this.call(
      "SearchESMM",
      buildSearch(this.companyTaxCode, externalCode, includeFiles, this.environment),
    );
    const raw = result.ESMM?.ESMM;
    const rows = Array.isArray(raw) ? raw : raw ? [raw] : [];
    if (rows.some((row: any) => row.ExternalDocumentNumber !== externalCode))
      throw new IsnetEsmmError(
        "uncertain",
        "İşNet sorgusu farklı bir harici belge kodu döndürdü.",
      );
    return rows as Record<string, any>[];
  }
}

export class IsnetEsmmTestClient extends IsnetEsmmClient {
  constructor(companyTaxCode: string, transport: typeof fetch = fetch) {
    super("test", companyTaxCode, transport);
  }
}

export class IsnetEsmmLiveClient extends IsnetEsmmClient {
  constructor(companyTaxCode: string, transport: typeof fetch = fetch) {
    super("live", companyTaxCode, transport);
  }
  override send(draft: EsmmTestDraft, reserve: (body: string) => Promise<void>) {
    return super.send(draft, reserve);
  }
}
