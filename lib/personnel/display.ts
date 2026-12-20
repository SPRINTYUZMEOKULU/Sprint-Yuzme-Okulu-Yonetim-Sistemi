export function cleanStaffName(value?: string | null) {
  const name = value?.trim() || "";
  return /^[-–—]+$/.test(name) ? "" : name;
}

export function inTeam(title?: string | null, role?: string | null) {
  const label = title?.trim().toLocaleLowerCase("tr-TR") || "";
  return role !== "guardian" && !/^(veli|guardian|öğrenci|kursiyer|veli\s*\/\s*kursiyer)$/.test(label);
}
