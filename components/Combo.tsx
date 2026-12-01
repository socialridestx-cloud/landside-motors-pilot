"use client";
import { useId, useMemo, useRef, useState } from "react";

/** Searchable select: type to filter, arrow keys to move, Enter to pick. Works with mouse and touch. */
export function Combo({ id, label, value, options, onChange, placeholder, disabled, emptyText }: {
  id: string; label: string; value: string; options: string[]; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; emptyText?: string;
}) {
  const [q, setQ] = useState<string | null>(null); // null = not typing, show the value
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listId = useId();
  const ref = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const t = (q ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return t ? options.filter((o) => o.toLowerCase().replace(/[^a-z0-9]/g, "").includes(t)) : options;
  }, [q, options]);

  function pick(o: string) {
    onChange(o);
    setQ(null);
    setOpen(false);
  }

  return (
    <div className="field combo">
      <label htmlFor={id}>{label}</label>
      <input
        ref={ref} id={id} className="input" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off"
        disabled={disabled} placeholder={placeholder} value={q ?? value}
        aria-activedescendant={open && shown[hi] ? `${listId}-${hi}` : undefined}
        onFocus={() => { setOpen(true); setHi(0); }}
        onBlur={() => setTimeout(() => { setOpen(false); setQ(null); }, 120)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(shown.length - 1, h + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
          else if (e.key === "Enter" && open && shown[hi]) { e.preventDefault(); pick(shown[hi]); }
          else if (e.key === "Escape") { setOpen(false); setQ(null); }
        }}
      />
      {open && !disabled && (
        <ul id={listId} role="listbox" className="combo-list" aria-label={label}>
          {shown.length === 0 && <li className="muted small" role="presentation">{emptyText ?? "No matches"}</li>}
          {shown.map((o, i) => (
            <li key={o} id={`${listId}-${i}`} role="option" aria-selected={o === value} className={i === hi ? "hi" : ""}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}>{o}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
