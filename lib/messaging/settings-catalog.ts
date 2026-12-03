import { SPRINT_MESSAGE_TEMPLATES, type SprintMessageTemplate } from "./sprint-message-catalog";
export async function loadMessageTemplates(db: any, organizationId: string): Promise<SprintMessageTemplate[]> {
  const { data, error } = await db.from("message_templates").select("template_key,title,body").eq("organization_id", organizationId).eq("is_active", true);
  if (error) throw Error("Mesaj şablonları yüklenemedi.");
  const rows = new Map<string, any>((data || []).map((r: any) => [r.template_key, r]));
  return SPRINT_MESSAGE_TEMPLATES.map(template => { const row = rows.get(template.key === "registration" ? "registration_completed" : template.key); return row ? { ...template, title: row.title, body: row.body } : template; });
}

export async function loadEditedMessageBodies(db: any, organizationId: string, keys: string[]): Promise<Record<string, string>> {
  const { data, error } = await db.from("message_templates").select("template_key,body")
    .eq("organization_id", organizationId).eq("is_active", true).gt("version", 1).in("template_key", keys);
  if (error) {
    console.error("Edited message templates could not be loaded", error.code);
    return {};
  }
  return Object.fromEntries((data || []).map((row: { template_key: string; body: string }) => [row.template_key, row.body]));
}
