"use client";

import { useActionState, useRef, useState } from "react";
import { renderSprintMessage } from "@/lib/messaging/sprint-message-catalog";
import { editableFields, fieldExamples } from "@/lib/messaging/template-fields";
import { saveSettingsTemplate, type SaveState } from "./central-actions";
import styles from "./template-form.module.css";

export type EditableTemplate = { template_key: string; title: string; body: string; version: number };

function TemplateForm({ template }: { template: EditableTemplate }) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveSettingsTemplate, { ok: false, message: "" });
  const [title, setTitle] = useState(template.title);
  const [body, setBody] = useState(template.body);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fields = editableFields(template.template_key, template.body);
  const examples = Object.fromEntries(fields.map(key => [key, fieldExamples[key]?.[1] ?? key.replaceAll("_", " ")]));

  function insertField(key: string) {
    const input = textarea.current;
    if (!input) return;
    const offset = input.selectionStart;
    const token = template.body.includes(`{{${key}}}`) ? `{{${key}}}` : `{${key}}`;
    const next = body.slice(0, offset) + token + body.slice(input.selectionEnd);
    if (next.length > input.maxLength) return;
    setBody(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(offset + token.length, offset + token.length);
    });
  }

  return <form action={action} className={styles.editor}>
    <input type="hidden" name="template_key" value={template.template_key}/>
    <input type="hidden" name="version" value={state.revision ?? template.version}/>
    <label>Şablon başlığı<input name="title" value={title} onChange={event => setTitle(event.target.value)} required maxLength={180}/></label>
    <label>Mesaj metni<textarea name="body" ref={textarea} value={body} onChange={event => setBody(event.target.value)} required maxLength={10000} rows={9}/></label>
    {fields.length > 0 && <div className={styles.fields} aria-label="Mesaja bilgi alanı ekle">
      {fields.map(key => <button key={key} type="button" onClick={() => insertField(key)}>
        + {template.template_key === "compensation" && key === "bitis_tarihi" ? "Telafi dahil planlanan bitiş" : fieldExamples[key]?.[0] ?? key.replaceAll("_", " ")}
      </button>)}
    </div>}
    <div className={styles.preview}>
      <header><strong>WhatsApp önizlemesi</strong><small>Örnek veriler</small></header>
      <p>{renderSprintMessage(body, examples)}</p>
    </div>
    {state.message && <p role="status">{state.message}</p>}
    <button className={styles.save} type="submit" disabled={pending}>{pending ? "Kaydediliyor…" : "Şablonu kaydet"}</button>
  </form>;
}

export default function TemplateEditor({ templates }: { templates: EditableTemplate[] }) {
  const [selected, setSelected] = useState("payment");
  const template = templates.find(row => row.template_key === selected) ?? templates[0];
  if (!template) return <p>Henüz düzenlenebilir şablon bulunmuyor.</p>;
  return <div className={styles.editor}>
    <label>Şablon<select value={template.template_key} onChange={event => setSelected(event.target.value)}>
      {templates.map(row => <option key={row.template_key} value={row.template_key}>{row.title}</option>)}
    </select></label>
    <TemplateForm key={`${template.template_key}:${template.version}`} template={template}/>
  </div>;
}
