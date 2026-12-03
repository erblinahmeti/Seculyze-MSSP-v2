import { useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import Switch from './Switch';

// ─── Toolbar controls ────────────────────────────────────────────────────────
//
// The row of search, filters and view controls above a list, as Incidents and
// Noise Reduction draw it: 42px tall, 8px radius, 14px text, white with the
// stroke border and a teal border on hover. Pages that grew their own smaller
// copies (the Cost pages had 30px, 12px controls and a native <select>) use
// these instead, so every toolbar in the app reads as the same component.

/** A plain toolbar button — the "Last 7 days", "Filters", "Columns" look. */
export const TOOLBAR_BTN =
  'flex items-center gap-2 px-[20px] py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] ' +
  'hover:border-[#2A96A8] transition-all text-sm text-[#092E3F] whitespace-nowrap';

/** Section title above a toolbar: "Alerts (23)". */
export function ListTitle({ title, count, children }: { title: string; count?: number; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <h1 className="text-[#092E3F]">
        {title}
        {count !== undefined && <span className="text-[#092E3F]/50"> ({count.toLocaleString()})</span>}
      </h1>
      {children}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: {
  value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <div className="relative flex-1 min-w-[280px]">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#092E3F]/40" />
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-[48px] pr-[16px] py-[10px] leading-5 bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:ring-2 focus:ring-[#2A96A8]/20 focus:border-[#2A96A8] transition-all"
      />
    </div>
  );
}

export interface MenuOption { value: string; label: string }

/**
 * A toolbar button that opens a list to pick one from — the date filter's
 * menu on Incidents. `searchable` adds a search field for long lists, such as
 * sixty tenants.
 */
export function MenuButton({ value, options, onChange, icon: Icon, prefix, searchable, align = 'left', label }: {
  value: string;
  options: MenuOption[];
  onChange: (v: string) => void;
  icon?: React.ElementType;
  /** Shown before the chosen label, e.g. "Sort:". */
  prefix?: string;
  searchable?: boolean;
  align?: 'left' | 'right';
  /** Accessible name. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find(o => o.value === value);
  const shown = q ? options.filter(o => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const close = () => { setOpen(false); setQ(''); };
  return (
    <div className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(o => !o)} className={TOOLBAR_BTN}>
        {Icon && <Icon className="w-4 h-4 text-[#092E3F]/60" />}
        <span>
          {prefix && <span className="text-[#092E3F]/60">{prefix} </span>}
          {current?.label ?? value}
        </span>
        <ChevronDown className="w-4 h-4 text-[#092E3F]/40" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} />
          <div className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-2 w-60 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-2 z-50`}>
            {searchable && (
              <div className="px-2 pb-2 mb-1 border-b border-gray-100">
                <input
                  autoFocus
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  placeholder="Search…"
                  className="w-full px-3 py-2 bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:border-[#2A96A8]"
                />
              </div>
            )}
            <div className="max-h-80 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
              {shown.map(o => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => { onChange(o.value); close(); }}
                  className={`w-full px-4 py-2.5 text-left text-sm transition-colors flex items-center justify-between ${
                    o.value === value ? 'bg-[#2A96A8]/10 text-[#2A96A8]' : 'text-[#092E3F] hover:bg-gray-50'
                  }`}
                >
                  <span className="truncate">{o.label}</span>
                  {o.value === value && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
              {shown.length === 0 && <p className="px-4 py-2.5 text-sm text-[#092E3F]/40">No matches</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A few mutually exclusive filters with counts — the Recommended / Your flows
 * tabs on Response Flow, at toolbar height.
 */
export function Segmented<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string; count?: number }[];
}) {
  return (
    <div className="flex items-center gap-1 h-[42px] bg-[#eef1f3] rounded-[8px] p-1">
      {options.map(o => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`h-full flex items-center gap-1.5 px-3 rounded-[8px] text-sm transition-colors whitespace-nowrap ${
            value === o.id ? 'bg-white text-[#092E3F] font-medium shadow-sm' : 'text-[#092E3F]/60 hover:text-[#092E3F]'
          }`}
        >
          {o.label}
          {o.count !== undefined && (
            <span className={`tabular-nums text-xs ${value === o.id ? 'text-[#092E3F]/50' : 'text-[#092E3F]/40'}`}>{o.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Icon-only view switch — Response Flow's list / card toggle, at toolbar height. */
export function ViewToggle<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; icon: React.ElementType; title: string }[];
}) {
  return (
    <div className="flex items-center gap-1 h-[42px] bg-[#eef1f3] rounded-[8px] p-1">
      {options.map(({ id, icon: Icon, title }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          title={title}
          aria-label={title}
          aria-pressed={value === id}
          className={`h-full w-[34px] flex items-center justify-center rounded-[8px] transition-colors ${
            value === id ? 'bg-white text-[#092E3F] shadow-sm' : 'text-[#6b828c] hover:text-[#092E3F]'
          }`}
        >
          <Icon className="w-4 h-4" />
        </button>
      ))}
    </div>
  );
}

/** A switch with its label in a toolbar box — "Show auto-closed" on Incidents. */
export function SwitchBox({ on, onChange, children, title }: {
  on: boolean; onChange: () => void; children: React.ReactNode; title?: string;
}) {
  return (
    <div
      onClick={onChange}
      className="flex items-center gap-2 px-3 py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all cursor-pointer select-none"
    >
      <Switch on={on} onChange={onChange} title={title} />
      <span className="text-sm text-[#092E3F] whitespace-nowrap">{children}</span>
    </div>
  );
}
