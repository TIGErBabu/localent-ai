// Phase E: one pill search bar per vertical landing — [what] | [where] |
// [brand CTA], scoped to that vertical by construction (the form submits to
// the vertical's search action with its type param fixed).
// Fixes round: the category slot is the shared RoleTypeahead (datalist),
// not a <select> — the same suggestions the /jobs filter shows, passed in
// by the landing page (open posts + visible talent of the vertical).
import { VERTICAL_META, type Vertical } from "@/lib/verticals";
import { categoryLabel, type RoleTypeaheadSuggestion } from "@/lib/config";
import { SEARCH_SCOPES } from "@/lib/utils";
import { Icon } from "@/components/ui";
import RoleTypeahead from "@/components/RoleTypeahead";

export default function PillSearch({
  vertical,
  defaultQ,
  defaultCategory,
  defaultScope,
  roleOptions = [],
}: {
  vertical: Vertical;
  defaultQ?: string;
  defaultCategory?: string;
  defaultScope?: string;
  roleOptions?: RoleTypeaheadSuggestion[];
}) {
  const meta = VERTICAL_META[vertical];
  return (
    <form
      method="GET"
      action={meta.searchAction}
      role="search"
      aria-label={`${meta.label} search`}
      className="flex w-full max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-[0_8px_30px_rgba(15,23,42,0.18)] sm:flex-row sm:items-stretch sm:rounded-full"
    >
      {Object.entries(meta.searchParams).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className="flex flex-1 items-center gap-2 px-3 py-2">
        <Icon name="search" className="h-5 w-5 shrink-0 text-slate-400" />
        <span className="sr-only">What are you looking for?</span>
        <input
          name="q"
          type="search"
          defaultValue={defaultQ ?? ""}
          placeholder={meta.searchPlaceholder}
          className="w-full min-w-0 bg-transparent text-slate-900 placeholder-slate-400 focus:outline-none"
        />
      </label>
      <div className="hidden w-px bg-slate-200 sm:block" aria-hidden />
      <div className="flex items-center gap-2 px-3 py-2 sm:w-48">
        <RoleTypeahead
          id={`pill-category-${vertical}`}
          name="category"
          defaultSlug={defaultCategory ?? ""}
          defaultLabel={defaultCategory ? categoryLabel(defaultCategory) : ""}
          suggestions={roleOptions}
          placeholder={`All ${meta.shortLabel} categories`}
          inputClassName="w-full min-w-0 bg-transparent text-slate-700 placeholder-slate-400 focus:outline-none"
          ariaLabel="Category"
        />
      </div>
      <div className="hidden w-px bg-slate-200 sm:block" aria-hidden />
      <label className="flex items-center gap-2 px-3 py-2 sm:w-44">
        <Icon name="pin" className="h-5 w-5 shrink-0 text-slate-400" />
        <span className="sr-only">Where</span>
        <select
          name="scope"
          defaultValue={defaultScope ?? "gainesville"}
          className="w-full min-w-0 bg-transparent text-slate-700 focus:outline-none"
        >
          {SEARCH_SCOPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="btn-action whitespace-nowrap !rounded-full px-6">
        {meta.searchCta}
      </button>
    </form>
  );
}
