import { useEffect } from 'react';
import { Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { useWorkspace } from '../WorkspaceContext';
import type { ChangeEntry } from '../ChangeHistory';

// ─── Settings building blocks ────────────────────────────────────────────────
//
// Every Settings section is a card with the same header, the same buttons and
// the same inputs, so twelve sections still read as one page.

/** One section: a white card, anchored for the page's section nav. */
export function SettingsCard({ id, children, className = '' }: { id?: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} data-settings-section={id} className={`scroll-mt-6 bg-white border border-[var(--stroke)] rounded-[8px] p-6 ${className}`}>
      {children}
    </section>
  );
}

/** Title, optional info tooltip and one-line description, with actions on the right. */
export function SectionHeader({ title, info, description, right, className = 'mb-4' }: {
  title: string;
  info?: React.ReactNode;
  description?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 className="text-sm font-semibold text-[#092E3F]">{title}</h2>
          {info && <InfoTip label={`About ${title}`}>{info}</InfoTip>}
        </div>
        {description && <p className="text-xs text-[#6b828c] mt-1 leading-5">{description}</p>}
      </div>
      {right && <div className="shrink-0 flex items-center gap-2">{right}</div>}
    </div>
  );
}

export function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={label}
          className="w-5 h-5 flex items-center justify-center rounded-[4px] text-[#87999f] hover:text-[#092E3F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40"
        >
          <Info className="w-4 h-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" sideOffset={6} className="max-w-[380px] px-3.5 py-3 text-left text-xs leading-5">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#092E3F] text-white text-sm font-medium rounded-[4px] hover:bg-[#0a3d52] disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
/** The one teal call to action on a section — Upgrade. */
export const BTN_TEAL =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#2A96A8] text-white text-sm font-medium rounded-[4px] hover:bg-[#1e7d8f] disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white border border-[var(--stroke)] text-sm font-medium text-[#092E3F] rounded-[4px] hover:border-[#2A96A8] hover:bg-[#f8fdfe] disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
export const BTN_SMALL =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--stroke)] text-xs font-medium text-[#092E3F] rounded-[4px] hover:border-[#2A96A8] hover:bg-[#f8fdfe] disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
export const BTN_GHOST =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm text-[#092E3F] rounded-[4px] hover:bg-[#f6f6f6] transition-colors';
export const INPUT =
  'w-full px-3 py-2 bg-white border border-[var(--stroke)] rounded-[4px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:border-[#2A96A8] disabled:bg-[#f6f6f6] disabled:text-[#87999f]';
export const LABEL = 'block text-xs font-medium text-[#092E3F] mb-1.5';

/** A labelled input with an optional unit on the right and a hint or error below. */
export function Field({ label, hint, error, suffix, children }: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  suffix?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <span className="relative block">
        {children}
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#87999f]">{suffix}</span>
        )}
      </span>
      {error ? <span className="block text-[11px] text-[#c0392b] mt-1">{error}</span>
        : hint ? <span className="block text-[11px] text-[#87999f] mt-1">{hint}</span> : null}
    </label>
  );
}

/** Save / Discard for a form with unsaved edits; nothing when it is clean. */
export function SaveBar({ dirty, valid = true, onSave, onDiscard, note }: {
  dirty: boolean;
  valid?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  note?: React.ReactNode;
}) {
  if (!dirty) return null;
  return (
    <div className="mt-4 pt-4 border-t border-gray-100 flex items-center gap-2">
      <span className="flex-1 text-xs text-[#c07d1e]">{note ?? 'Unsaved changes'}</span>
      <button onClick={onDiscard} className={BTN_GHOST}>Discard</button>
      <button onClick={onSave} disabled={!valid} className={BTN_PRIMARY}>Save</button>
    </div>
  );
}

/** A small centred confirm, for the few actions that can't be undone. */
export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onCancel} />
      <div role="alertdialog" aria-modal="true" aria-label={title} className="relative w-full max-w-[420px] bg-white rounded-[8px] shadow-2xl p-5">
        <h3 className="text-base font-semibold text-[#092E3F]">{title}</h3>
        <div className="text-sm text-[#092E3F]/70 mt-2 leading-6">{body}</div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onCancel} className={BTN_GHOST}>Cancel</button>
          <button onClick={onConfirm} className="inline-flex items-center px-3.5 py-2 bg-[#c0392b] text-white text-sm font-medium rounded-[4px] hover:bg-[#a93226] transition-colors">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "kristian@seculyze.com" → "KR"; "Lena Hoff" → "LH". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)).toUpperCase();
}

export const now = () => new Date().toISOString();
export const CURRENT_USER = { name: 'John Doe', email: 'john.doe@seculyze.com' };

/**
 * A standalone tenant is its own company: the people in its history and its
 * user list sign in with its own domain, never seculyze.com. The mock data is
 * written once, in MSSP terms, and re-addressed here for the single view.
 */
export function useScoped() {
  const ws = useWorkspace();
  const domain = ws.single ? `${(ws.tenant ?? 'company').toLowerCase().replace(/[^a-z0-9]/g, '')}.com` : 'seculyze.com';
  const email = (e: string) => (ws.single ? e.replace(/@seculyze\.com$/, `@${domain}`) : e);
  return {
    domain,
    me: email(CURRENT_USER.email),
    email,
    entries: (list: ChangeEntry[]) => list.map(x => ({ ...x, by: email(x.by) })),
  };
}
