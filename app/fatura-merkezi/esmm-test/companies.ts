export const ESMM_TEST_COMPANIES = [
  { code: "1234567801", name: "Test Firma 01" },
  { code: "4810173324", name: "İşNet test firması" },
] as const;

export function isEsmmTestCompany(code: string) {
  return ESMM_TEST_COMPANIES.some((company) => company.code === code);
}
