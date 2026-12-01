// Phase F: talent intake by typing, not ticking. The checkbox grid of
// tech roles is gone — anyone who didn't fit a box felt they didn't
// belong. Now the form leads with "What do you do?" (free text +
// suggestions from the built-ins + custom roles already in use), Skills
// free text is promoted, and "Roles you're looking into" takes up to 4
// typed roles with the same suggestions. All three land in the existing
// skills + categories arrays (lib/phase-f.ts parseTalentIntake) — the
// "looking into" roles + typed skills are what AI matching will run on
// later (matching itself is NOT in this phase).
"use client";

import { useState } from "react";

export interface RoleSuggestion {
  slug: string;
  label: string;
}

export default function TalentRoleFields({
  suggestions,
  defaultPrimaryRole = "",
  defaultLookingInto = [],
  defaultSkills = "",
  idPrefix,
}: {
  suggestions: RoleSuggestion[];
  defaultPrimaryRole?: string;
  defaultLookingInto?: string[];
  defaultSkills?: string;
  idPrefix: string;
}) {
  const [lookingInto, setLookingInto] = useState<string[]>(defaultLookingInto.slice(0, 4));
  const [draft, setDraft] = useState("");

  const addDraft = () => {
    const value = draft.trim();
    if (!value) return;
    if (lookingInto.length >= 4) return;
    if (lookingInto.some((r) => r.toLowerCase() === value.toLowerCase())) return;
    setLookingInto([...lookingInto, value]);
    setDraft("");
  };

  return (
    <>
      <div>
        <label className="label" htmlFor={`${idPrefix}-primary-role`}>What do you do?</label>
        <input
          id={`${idPrefix}-primary-role`}
          name="primaryRole"
          type="text"
          required
          list={`${idPrefix}-role-suggestions`}
          defaultValue={defaultPrimaryRole}
          placeholder="e.g. AI Engineer, Nanny, React developer"
          autoComplete="off"
          className="input"
        />
        <datalist id={`${idPrefix}-role-suggestions`}>
          {suggestions.map((s) => (
            <option key={s.slug} value={s.label} />
          ))}
        </datalist>
        <p className="mt-1 text-xs text-slate-500">Type what you do — pick a suggestion or write your own. This is the role employers and customers match on first.</p>
      </div>
      <div>
        <label className="label" htmlFor={`${idPrefix}-skills`}>Skills (comma-separated)</label>
        <input
          id={`${idPrefix}-skills`}
          name="skills"
          type="text"
          defaultValue={defaultSkills}
          placeholder="e.g. TypeScript, React, PostgreSQL — or patience, first aid, gardening"
          className="input"
        />
        <p className="mt-1 text-xs text-slate-500">The specific tools, stacks or hands-on skills you bring. Free text — add whatever describes you.</p>
      </div>
      <div>
        <label className="label" htmlFor={`${idPrefix}-looking-into-draft`}>Roles you&apos;re looking into (up to 4)</label>
        <div className="flex gap-2">
          <input
            id={`${idPrefix}-looking-into-draft`}
            type="text"
            value={draft}
            list={`${idPrefix}-role-suggestions`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
            placeholder="e.g. Product Manager"
            autoComplete="off"
            className="input flex-1"
            disabled={lookingInto.length >= 4}
          />
          <button type="button" onClick={addDraft} disabled={lookingInto.length >= 4 || !draft.trim()} className="btn-ghost shrink-0">
            Add
          </button>
        </div>
        <input type="hidden" name="lookingInto" value={lookingInto.join(", ")} />
        {lookingInto.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {lookingInto.map((role) => (
              <span key={role} className="inline-flex items-center gap-1.5 rounded-full border border-trust bg-trust-soft px-3 py-1 text-sm font-medium text-trust">
                {role}
                <button
                  type="button"
                  aria-label={`Remove ${role}`}
                  onClick={() => setLookingInto(lookingInto.filter((r) => r !== role))}
                  className="font-bold hover:text-red-700"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-xs text-slate-500">Roles you want to grow into — for matching later. Optional; type one and press Add.</p>
        )}
        {lookingInto.length >= 4 && (
          <p className="mt-1 text-xs text-slate-500">That&apos;s 4 — the most we track for matching. Swap one out to add another.</p>
        )}
      </div>
    </>
  );
}
