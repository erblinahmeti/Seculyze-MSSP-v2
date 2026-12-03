import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { formatDateTime } from './dates';

// ─── Change history ──────────────────────────────────────────────────────────
//
// The one way a configuration setting says who changed it, to what, and when.
// LLM Alert Analysis and the Configurations page both use it, and any other
// setting can: map its own records to ChangeEntry and drop these in.
//
// Both pieces render nothing until there is a change to show — a setting that
// has never been touched needs no "never changed" line.

export interface ChangeEntry {
  /** What changed, as a short past-tense phrase: "Enabled", "Turned off for Garmont". */
  change: string;
  /** Who made the change — an email. */
  by: string;
  /** When, as an ISO timestamp. */
  at: string;
  /** Optional context, e.g. "bulk action · 12 tenants". */
  note?: string;
}

/** "Last modified by … on …" — the latest entry, or nothing. Entries are newest first. */
export function LastModified({ entries, className = '' }: { entries: ChangeEntry[]; className?: string }) {
  const last = entries[0];
  if (!last) return null;
  return (
    <p className={`text-xs text-[#6b828c] ${className}`}>
      Last modified by <span className="text-[#092E3F]">{last.by}</span> on {formatDateTime(last.at)}
    </p>
  );
}

/** Every change, newest first, folded under a count. */
export function ChangeHistory({ entries, defaultOpen = false, collapsible = true, limit = 8, className = '' }: {
  entries: ChangeEntry[];
  defaultOpen?: boolean;
  /** False when something around it already folds it, e.g. an expanded table row: just the list. */
  collapsible?: boolean;
  /** How many to show before "Show all". */
  limit?: number;
  className?: string;
}) {
  const [isOpen, setOpen] = useState(defaultOpen);
  const [all, setAll] = useState(false);
  if (entries.length === 0) return null;
  const open = !collapsible || isOpen;
  const shown = all ? entries : entries.slice(0, limit);

  return (
    <div className={className}>
      {collapsible && <button
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs text-[#6b828c] hover:text-[#092E3F]"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        Change history ({entries.length})
      </button>}
      {open && (
        <>
          <ul className={`${collapsible ? 'mt-2 ' : ''}ml-[18px] list-disc space-y-0.5 text-xs text-[#092E3F]/70 marker:text-[#092E3F]/50`}>
            {shown.map((e, i) => (
              <li key={i}>
                {e.change} by {e.by} on {formatDateTime(e.at)}
                {e.note && <span className="text-[#87999f]"> · {e.note}</span>}
              </li>
            ))}
          </ul>
          {entries.length > shown.length && (
            <button onClick={() => setAll(true)} className="mt-1.5 ml-[18px] text-xs font-medium text-[#2A96A8] hover:text-[#1e7d8f]">
              Show all {entries.length}
            </button>
          )}
        </>
      )}
    </div>
  );
}
