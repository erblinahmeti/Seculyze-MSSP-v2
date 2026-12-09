import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { Bell, BellOff, Check, Plus, X } from 'lucide-react';
import { TABLE_SHELL, GRID_SCROLL, GRID_HEAD, GRID_BODY, GRID_ROW_BASE } from './tableStyles';
import { useWorkspace } from './WorkspaceContext';
import { itsmLogo } from './itsm';
import {
  useNotifyRules, setRuleChannels, channelKind, CONNECTED_ITSM,
  type NotifyRule,
} from './notifyRules';
import { SECTIONS, KIND_META, type PersonKind } from './notifyShared';
import NotificationsColumns from './NotificationsColumns';

// ─── Notifications · V1 (by trigger) ───────────────────────────────────────────────────────────
//
// One question per row: when this happens, who hears about it, and how. The
// triggers are fixed — they ship with the product — so the page never asks you
// to build a rule. It asks you to fill in the three ways out of each one:
//
//   E-mail  — addresses, as many as you like
//   SMS     — phone numbers
//   Ticket  — the ITSMs this MSSP has connected, switched on per trigger
//
// The three are columns rather than a "+ Add channel" menu per row, because the
// thing you scan for is the gap — which trigger has nobody — and a gap reads at
// a glance across a column, not inside a menu.
//
// Changes apply as you make them. There is no Save: a notification setting that
// is only half saved is a trigger firing into an empty room, which is exactly
// what this page exists to prevent. Removing someone offers an Undo instead.

const COLS =
  'grid grid-cols-[minmax(220px,1.15fr)_minmax(230px,1.3fr)_minmax(180px,1fr)_minmax(310px,auto)] gap-4';


// ─── page ────────────────────────────────────────────────────────────────────

export type NotifyVersion = 'v1' | 'v2';

const VERSION_KEY = 'seculyze:notifications-version';
const readVersion = (): NotifyVersion => {
  try { return localStorage.getItem(VERSION_KEY) === 'v2' ? 'v2' : 'v1'; } catch { return 'v1'; }
};

export default function Notifications({ focus, onNavigate }: {
  /**
   * Which section or trigger the reader was sent here for — a section id
   * ('incident' | 'budget' | 'anomaly') or a rule id ('incident-tp'). The
   * Incidents card and Configurations' safeguard cards deep-link with it.
   */
  focus?: string;
  /** Takes a page key, optionally with a deep-link argument after '?'. */
  onNavigate?: (page: string) => void;
} = {}) {
  const ws = useWorkspace();
  const [flash, setFlash] = useState<string | null>(null);
  // Two designs of the same settings, kept side by side to put in front of
  // users. Both edit the one shared store, so switching never loses a change.
  const [version, setVersionState] = useState<NotifyVersion>(readVersion);
  const setVersion = (v: NotifyVersion) => {
    setVersionState(v);
    try { localStorage.setItem(VERSION_KEY, v); } catch { /* private window */ }
  };

  // Land on what the reader was sent for, and point at it for a moment. Both
  // designs carry the same ids, so the deep link works in either.
  useEffect(() => {
    if (!focus) return;
    const el =
      document.getElementById(`notify-rule-${focus}`) ?? document.getElementById(`notify-${focus}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlash(focus);
    const t = setTimeout(() => setFlash(null), 2200);
    return () => clearTimeout(t);
  }, [focus]);

  const onAddItsm = onNavigate ? () => onNavigate('settings?focus=integrations') : undefined;

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto">
      <div className="p-6 max-w-[1280px]">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[8px] bg-[#092E3F] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-[#092E3F] text-xl font-semibold">Notifications</h1>
              <p className="text-sm text-[#092E3F]/60">
                {ws.single
                  ? 'Choose who hears about what happens in your workspace, and how — by e-mail, SMS or a ticket.'
                  : 'Choose who hears about what happens across your tenants, and how — by e-mail, SMS or a ticket.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <span className="text-[11px] text-[#092E3F]/45">Prototype</span>
            <div className="inline-flex p-0.5 bg-[#e8edef] rounded-[4px]" role="group" aria-label="Design version">
              <Seg active={version === 'v1'} onClick={() => setVersion('v1')}>V1 · By trigger</Seg>
              <Seg active={version === 'v2'} onClick={() => setVersion('v2')}>V2 · Columns</Seg>
            </div>
          </div>
        </div>

        {version === 'v1'
          ? <ByTrigger flash={flash} onAddItsm={onAddItsm} />
          : <NotificationsColumns flash={flash} onAddItsm={onAddItsm} />}
      </div>
    </div>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] text-xs font-medium transition-colors ${
        active
          ? 'bg-white text-[#092E3F] shadow-[0px_1px_2px_0px_rgba(9,46,63,0.10)]'
          : 'text-[#092E3F]/55 hover:text-[#092E3F]/80'
      }`}
    >
      {children}
    </button>
  );
}

// ─── V1 · by trigger ─────────────────────────────────────────────────────────

function ByTrigger({ flash, onAddItsm }: { flash: string | null; onAddItsm?: () => void }) {
  const ws = useWorkspace();
  const rules = useNotifyRules();

  // Everyone already on some trigger, so adding them to the next is a click.
  const known = (kind: PersonKind) =>
    [...new Set(rules.flatMap(r => r.channels).filter(c => channelKind(c) === kind))];

  return (
        <div className="space-y-6">
          {SECTIONS.map(section => {
            const sectionRules = rules.filter(r => r.section === section.id);
            const covered = sectionRules.filter(r => r.channels.length > 0).length;
            const all = covered === sectionRules.length;
            return (
              <section
                key={section.id}
                id={`notify-${section.id}`}
                className={`${TABLE_SHELL} scroll-mt-6 transition-shadow ${
                  flash === section.id ? 'ring-2 ring-[#2A96A8]/40' : ''
                }`}
              >
                <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--stroke)]">
                  <span className="w-8 h-8 shrink-0 flex items-center justify-center rounded-[8px] bg-[#e5f2f4]">
                    <section.icon className="w-4 h-4 text-[#2A96A8]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-[#092E3F]">{section.title}</h2>
                      {/* One setup for the whole MSSP, not one per tenant — a
                          decision, not a gap: the same people watch the book. */}
                      {!ws.single && (
                        <span
                          title="Set once and applied to every tenant"
                          className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium bg-gray-100 text-[#5c707a]"
                        >
                          All tenants
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#5c707a]">{section.description}</p>
                  </div>
                  <span className={`shrink-0 text-xs ${all ? 'text-[#5c707a]' : 'text-[#092E3F]'}`}>
                    {all
                      ? 'Every trigger notifies someone'
                      : covered === 0
                        ? 'Nobody is notified yet'
                        : `${sectionRules.length - covered} of ${sectionRules.length} notify nobody`}
                  </span>
                </div>

                <div className={GRID_SCROLL}>
                  <div className="min-w-max min-[1180px]:min-w-0">
                    <div className={`${COLS} ${GRID_HEAD}`}>
                      <span>When</span>
                      <span>E-mail</span>
                      <span>SMS</span>
                      <span className="flex items-center justify-between gap-2">
                        Ticket
                        {onAddItsm && (
                          <button
                            type="button"
                            onClick={onAddItsm}
                            title="Connect another ITSM in Settings › Third-party apps"
                            className="inline-flex items-center gap-1 -my-1 h-6 px-1.5 rounded-[4px] normal-case tracking-normal text-xs font-medium text-[#2A96A8] hover:bg-[#2A96A8]/10 transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            Add ITSM
                          </button>
                        )}
                      </span>
                    </div>

                    <div className={GRID_BODY}>
                      {sectionRules.map(rule => (
                        <RuleRow
                          key={rule.id}
                          rule={rule}
                          flash={flash === rule.id}
                          knownEmails={known('email')}
                          knownPhones={known('sms')}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
  );
}

// ─── one trigger ─────────────────────────────────────────────────────────────

function RuleRow({ rule, flash, knownEmails, knownPhones }: {
  rule: NotifyRule;
  flash: boolean;
  knownEmails: string[];
  knownPhones: string[];
}) {
  const nobody = rule.channels.length === 0;
  return (
    <div
      id={`notify-rule-${rule.id}`}
      className={`${COLS} ${GRID_ROW_BASE} items-start scroll-mt-24 ${
        flash ? 'bg-[#2A96A8]/[0.06]' : 'hover:bg-[#fafbfb]'
      }`}
    >
      <div className="min-w-0 pt-1">
        <p className="text-sm text-[#092E3F]">{rule.when}</p>
        {rule.detail && <p className="text-xs text-[#87999f] mt-0.5">{rule.detail}</p>}
        {nobody && (
          <p className="flex items-center gap-1 mt-1.5 text-[11px] text-[#5c707a]">
            <BellOff className="w-3 h-3" />
            Nobody is notified
          </p>
        )}
      </div>
      <PeopleCell rule={rule} kind="email" known={knownEmails} />
      <PeopleCell rule={rule} kind="sms" known={knownPhones} />
      <TicketCell rule={rule} />
    </div>
  );
}

// ─── e-mail / SMS ────────────────────────────────────────────────────────────

function PeopleCell({ rule, kind, known }: { rule: NotifyRule; kind: PersonKind; known: string[] }) {
  const meta = KIND_META[kind];
  const values = rule.channels.filter(c => channelKind(c) === kind);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (adding) inputRef.current?.focus(); }, [adding]);

  const close = () => { setAdding(false); setDraft(''); setError(null); };

  const add = (raw: string) => {
    const parts = meta.split(raw).map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) { close(); return; }
    const bad = parts.find(p => !meta.valid(p));
    if (bad) { setError(meta.invalid); return; }
    setRuleChannels(rule.id, cs => [...cs, ...parts.filter(p => !cs.includes(p))]);
    setDraft('');
    setError(null);
    inputRef.current?.focus();
  };

  const remove = (value: string) => {
    setRuleChannels(rule.id, cs => cs.filter(c => c !== value));
    toast(`${value} removed from “${rule.when}”`, {
      action: { label: 'Undo', onClick: () => setRuleChannels(rule.id, cs => (cs.includes(value) ? cs : [...cs, value])) },
    });
  };

  const suggestions = known
    .filter(k => !values.includes(k) && k.toLowerCase().includes(draft.trim().toLowerCase()))
    .slice(0, 5);

  return (
    <div className="min-w-0 flex flex-wrap items-center gap-1.5">
      {values.map(v => (
        <span
          key={v}
          className="group inline-flex items-center gap-1 max-w-full h-7 pl-2 pr-1 rounded-[4px] bg-[#2A96A8]/10 text-xs text-[#092E3F]"
        >
          <span className="truncate">{v}</span>
          <button
            type="button"
            onClick={() => remove(v)}
            aria-label={`Remove ${v}`}
            title="Remove"
            className="w-5 h-5 shrink-0 flex items-center justify-center rounded-[4px] text-[#092E3F]/50 hover:text-[#092E3F] hover:bg-[#2A96A8]/15 transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}

      {adding ? (
        <div className="relative w-full">
          <input
            ref={inputRef}
            value={draft}
            onChange={e => { setDraft(e.target.value); setError(null); }}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); add(draft); }
              if (e.key === 'Escape') close();
            }}
            onBlur={() => { if (!draft.trim()) close(); }}
            placeholder={meta.placeholder}
            aria-invalid={!!error}
            className={`w-full h-7 px-2 rounded-[4px] border bg-white text-xs text-[#092E3F] placeholder:text-[#87999f]
                        focus:outline-none focus:ring-2 ${
                          error ? 'border-red-400 focus:ring-red-200' : 'border-[var(--stroke)] focus:ring-[#2A96A8]/30 focus:border-[#2A96A8]'
                        }`}
          />
          {error ? (
            <p className="mt-1 text-[11px] text-red-600">{error}</p>
          ) : (
            <p className="mt-1 text-[11px] text-[#87999f]">Enter to add · Esc to cancel</p>
          )}
          {suggestions.length > 0 && !error && (
            <div className="absolute left-0 right-0 top-8 z-20 py-1 bg-white border border-[var(--stroke)] rounded-[4px] shadow-lg">
              <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-medium uppercase tracking-wide text-[#87999f]">
                Already notified elsewhere
              </p>
              {suggestions.map(s => (
                <button
                  key={s}
                  type="button"
                  // Before the input's blur, so the click lands.
                  onMouseDown={e => { e.preventDefault(); add(s); }}
                  className="w-full text-left px-2.5 py-1.5 text-xs text-[#092E3F] hover:bg-[#fafbfb] truncate"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-[4px] border border-dashed border-[#c9d3d6] text-xs text-[#5c707a]
                     hover:border-[#2A96A8] hover:text-[#2A96A8] transition-colors"
        >
          <Plus className="w-3 h-3" />
          {values.length ? 'Add' : kind === 'email' ? 'Add e-mail' : 'Add number'}
        </button>
      )}
    </div>
  );
}

// ─── ticket ──────────────────────────────────────────────────────────────────

function TicketCell({ rule }: { rule: NotifyRule }) {
  const toggle = (itsm: string) =>
    setRuleChannels(rule.id, cs => (cs.includes(itsm) ? cs.filter(c => c !== itsm) : [...cs, itsm]));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {CONNECTED_ITSM.map(itsm => {
        const on = rule.channels.includes(itsm);
        const logo = itsmLogo(itsm);
        return (
          <button
            key={itsm}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(itsm)}
            title={on ? `Stop raising a ${itsm} ticket` : `Raise a ${itsm} ticket`}
            className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-[4px] border text-xs transition-colors ${
              on
                ? 'border-[#2A96A8] bg-[#2A96A8]/10 text-[#092E3F]'
                : 'border-[var(--stroke)] bg-white text-[#87999f] hover:border-[#2A96A8]/50 hover:text-[#092E3F]'
            }`}
          >
            {logo && (
              <img
                src={logo}
                alt=""
                className={`w-3.5 h-3.5 object-contain transition ${on ? '' : 'grayscale opacity-50'}`}
              />
            )}
            {itsm}
            {on && <Check className="w-3 h-3 text-[#2A96A8]" />}
          </button>
        );
      })}
    </div>
  );
}
