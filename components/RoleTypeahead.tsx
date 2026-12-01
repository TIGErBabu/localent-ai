// Fixes round: one shared role/category typeahead for the /jobs filter and
// the PillSearch bars. The dropdowns are gone — a visitor types, the
// browser's native datalist shows the suggestions (same pattern as
// TalentRoleFields + the Tech post form, so no custom panel to clip inside
// the landing heroes' overflow-hidden sections and no sideways scroll at
// 390px). Selecting a suggestion puts its label in the box; the hidden
// input named "category" carries the slug, keeping the existing GET
// contract (category as a slug, empty = all categories). Typing free text
// that matches no suggestion resolves to the slugified text, so the search
// shows the honest empty state instead of silently clearing the filter.
// The count rides on the option's label attribute ("3 open") — Chrome
// shows it as secondary text next to the role; other browsers show the
// role alone, which is still correct.
"use client";

import { useState } from "react";
import { slugify } from "@/lib/utils";
import type { RoleTypeaheadSuggestion } from "@/lib/config";

export default function RoleTypeahead({
  id,
  name,
  defaultSlug = "",
  defaultLabel = "",
  suggestions,
  placeholder,
  inputClassName = "input",
  ariaLabel,
}: {
  id: string;
  name: string;
  defaultSlug?: string;
  defaultLabel?: string;
  suggestions: RoleTypeaheadSuggestion[];
  placeholder: string;
  inputClassName?: string;
  ariaLabel?: string;
}) {
  const [value, setValue] = useState(defaultLabel);
  const [category, setCategory] = useState(defaultSlug);

  const resolve = (text: string): string => {
    const t = text.trim();
    if (!t) return "";
    const hit = suggestions.find((s) => s.label.toLowerCase() === t.toLowerCase());
    if (hit) return hit.slug;
    return slugify(t);
  };

  return (
    <div className="relative w-full min-w-0">
      <input
        id={id}
        type="text"
        value={value}
        list={`${id}-suggestions`}
        autoComplete="off"
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(e) => {
          setValue(e.target.value);
          setCategory(resolve(e.target.value));
        }}
        className={inputClassName}
      />
      <datalist id={`${id}-suggestions`}>
        {suggestions.map((s) => (
          <option
            key={s.slug}
            value={s.label}
            label={s.source === "jobs" ? `${s.openJobs} open` : undefined}
          />
        ))}
      </datalist>
      <input type="hidden" name={name} value={category} />
    </div>
  );
}
