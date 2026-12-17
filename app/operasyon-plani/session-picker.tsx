"use client";

import { useState } from "react";

export default function SessionPicker({ initial, items }: {
  initial: string;
  items: { id: string; label: string }[];
}) {
  const [value, setValue] = useState(initial);
  const selected = items.find(item => item.id === value);
  return <label>Seans ve grup
    <span className="assignmentPicker">
      <select name="seans" required value={selected?.id || ""} disabled={!items.length}
        onChange={event => setValue(event.target.value)}>
        <option value="">Seçilen günün seansları</option>
        {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <span aria-hidden="true">{selected?.label || "Seçilen günün seansları"}</span>
    </span>
  </label>;
}
