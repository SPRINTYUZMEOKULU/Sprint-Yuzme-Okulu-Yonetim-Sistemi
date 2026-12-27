/** Package values use short keys; groups historically use Turkish labels. */
export function normalizeCourseType(value?: string | null): string {
  const text = (value || "").trim().toLocaleLowerCase("tr-TR");
  if (["child", "çocuk", "çocuk yüzme kursu"].includes(text)) return "child";
  if (["adult", "yetişkin", "yetişkin yüzme kursu"].includes(text)) return "adult";
  if (["team", "takım", "takım / performans", "altyapı", "performans"].includes(text)) return "team";
  if (["private", "özel", "özel ders"].includes(text)) return "private";
  return text;
}
export function packageMatchesCourse(packageType?: string | null, groupType?: string | null): boolean {
  const pack = normalizeCourseType(packageType);
  const group = normalizeCourseType(groupType);
  return !pack || !group || pack === group;
}

/** Apply the same public course selection rule before rendering and saving. */
export function publicPackageMatches(pack: { course_type?: string | null; name: string }, course?: string | null): boolean {
  const kind = normalizeCourseType(course);
  
  if (kind !== "child" && kind !== "adult" && kind !== "team") return true;
  const name = pack.name.trim().toLocaleLowerCase("tr-TR");
  const fallback = /^çocuk(?:\s|$)/.test(name) ? "child" : /^yetişkin(?:\s|$)/.test(name) ? "adult" : "";
  const packageKind = normalizeCourseType(pack.course_type?.trim() || fallback);
  // Public team registration is for the youth squad. Keep dedicated team packages eligible.
  if (kind === "team") return packageKind === "child" || packageKind === "team";
  return packageMatchesCourse(packageKind, kind);
}
