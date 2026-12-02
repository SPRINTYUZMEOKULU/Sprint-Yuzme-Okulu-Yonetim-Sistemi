const levelHues: Record<string, number> = { başlangıç: 217, temel: 146, orta: 32, ileri: 332 };
const palette = [217, 148, 32, 332, 267, 187, 5, 111, 291, 53, 198, 248, 17, 170, 310, 80];

export function levelKey(name: string) {
  return name.trim().toLocaleLowerCase("tr-TR");
}

export function coachHues(ids: string[]) {
  return new Map([...new Set(ids)].sort().map((id, index) =>
    [id, palette[index] ?? (index * 137.508) % 360] as const));
}

export function levelHue(name: string, names: string[]) {
  const key = levelKey(name);
  if (key in levelHues) return levelHues[key];
  const custom = [...new Set(names.map(levelKey))].filter((level) => !(level in levelHues)).sort();
  const index = Math.max(0, custom.indexOf(key));
  return [267, 187, 5, 111, 291, 53, 198, 248][index] ?? ((index - 8) * 137.508 + 11) % 360;
}

export function badgeColors(hue: number, kind: "coach" | "level") {
  return {
    backgroundColor: `hsl(${hue} 75% ${kind === "coach" ? 92 : 96}%)`,
    borderColor: `hsl(${hue} 58% ${kind === "coach" ? 82 : 90}%)`,
    color: `hsl(${hue} 74% 25%)`,
  };
}
