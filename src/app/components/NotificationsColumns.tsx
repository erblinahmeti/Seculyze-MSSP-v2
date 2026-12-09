import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { ArrowLeft, Check, ChevronRight, Mail, Plus, Smartphone, Ticket, X } from 'lucide-react';
import { useWorkspace } from './WorkspaceContext';
import { itsmLogo } from './itsm';
import {
  useNotifyRules, setRuleChannels, channelKind, CONNECTED_ITSM,
  type NotifyRule, type ChannelKind,
} from './notifyRules';
import { SECTIONS, KIND_META, type PersonKind } from './notifyShared';

// ─── Notifications · V2 (columns) ────────────────────────────────────────────
//
// Built from the lo-fi the team liked for its hierarchy: section, then each
// trigger as a column that reads as a sentence — a small lead-in ("If any
// budget is") over the trigger in large type ("Projected to breach") — with a
// hairline under it, then who is notified, one per line, then Add.
//
// Everything on the page is one of four sizes, and you can scan any column
// top to bottom without reading the others. The how (e-mail, SMS, a ticket) is
// an icon on each entry rather than a column of its own, so a trigger with one
// person on it takes one line, not three empty cells.

/** Each trigger as a lead-in and a headline, so the column reads as a sentence. */
const HEADLINE: Record<string, { lead: string; title: string }> = {
  'incident-tp': { lead: 'Gets notified for', title: 'True Positives' },
  'incident-high': { lead: 'Gets notified for', title: 'Threat Intel: High' },
  'incident-medium': { lead: 'Gets notified for', title: 'Threat Intel: Medium' },
  'incident-low': { lead: 'Gets notified for', title: 'Threat Intel: Low' },
  'budget-projected': { lead: 'If any budget is', title: 'Projected to breach' },
  'budget-breached': { lead: 'If any budget has', title: 'Breached its limit' },
  'anomaly-spike': { lead: 'If the detector finds', title: 'An ingestion spike' },
  'anomaly-high': { lead: 'If the detector finds', title: 'A high ingestion spike' },
  'anomaly-quiet': { lead: 'If there is no ingestion for', title: '24 hours' },
};

const ORDER: Record<ChannelKind, number> = { email: 0, sms: 1, itsm: 2 };

export default function NotificationsColumns({ flash, onAddItsm }: {
  flash: string | null;
  onAddItsm?: () => void;
}) {
  const ws = useWorkspace();
  const rules = useNotifyRules();

  // Everyone already on some trigger, offered first when adding to the next.
  const known = (kind: PersonKind) =>
    [...new Set(rules.flatMap(r => r.channels).filter(c => channelKind(c) === kind))];

  return (
    <div className="bg-white border border-[var(--stroke)] rounded-[8px] divide-y divide-[var(--stroke)]">
      {SECTIONS.map(section => {
        const sectionRules = rules.filter(r => r.section === section.id);
        const silent = sectionRules.filter(r => r.channels.length === 0).length;
        return (
          <section
            key={section.id}
            id={`notify-${section.id}`}
            className={`px-6 pt-6 pb-7 scroll-mt-6 transition-colors first:rounded-t-[8px] last:rounded-b-[8px] ${
              flash === section.id ? 'bg-[#2A96A8]/[0.05]' : ''
            }`}
          >
            <div className="flex items-center gap-2 mb-5">
              <h2 className="text-sm font-bold uppercase tracking-[0.08em] text-[#092E3F]">{section.title}</h2>
              {!ws.single && (
                <span
                  title="Set once and applied to every tenant"
                  className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium bg-gray-100 text-[#5c707a]"
                >
                  All tenants
                </span>
              )}
              <span className="ml-auto text-xs text-[#87999f]">
                {silent === 0
                  ? 'Every trigger notifies someone'
                  : silent === sectionRules.length
                    ? 'Nobody is notified yet'
                    : `${silent} of ${sectionRules.length} notify nobody`}
              </span>
            </div>

            <div className="grid gap-x-10 gap-y-8 grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
              {sectionRules.map(rule => (
                <TriggerColumn
                  key={rule.id}
                  rule={rule}
                  flash={flash === rule.id}
                  knownEmails={known('email')}
                  knownPhones={known('sms')}
                  onAddItsm={onAddItsm}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ─── one trigger ─────────────────────────────────────────────────────────────

function TriggerColumn({ rule, flash, knownEmails, knownPhones, onAddItsm }: {
  rule: NotifyRule;
  flash: boolean;
  knownEmails: string[];
  knownPhones: string[];
  onAddItsm?: () => void;
}) {
  const head = HEADLINE[rule.id] ?? { lead: '', title: rule.when };
  const channels = [...rule.channels].sort((a, b) => ORDER[channelKind(a)] - ORDER[channelKind(b)]);

  const remove = (value: string) => {
    setRuleChannels(rule.id, cs => cs.filter(c => c !== value));
    toast(`${value} removed from “${head.title}”`, {
      action: { label: 'Undo', onClick: () => setRuleChannels(rule.id, cs => (cs.includes(value) ? cs : [...cs, value])) },
    });
  };

  return (
    <div
      id={`notify-rule-${rule.id}`}
      className={`min-w-0 scroll-mt-24 -m-2 p-2 rounded-[8px] transition-colors ${flash ? 'bg-[#2A96A8]/[0.08]' : ''}`}
    >
      <p className="text-xs text-[#87999f]">{head.lead}</p>
      <h3 title={rule.detail} className="mt-0.5 pb-2.5 border-b border-[var(--stroke)] text-lg leading-snug text-[#092E3F]">
        {head.title}
      </h3>

      <div className="mt-3 space-y-2">
        {channels.length === 0 ? (
          <p className="text-xs text-[#87999f] py-1">Nobody is notified.</p>
        ) : (
          channels.map(c => (
            <div key={c} className="flex items-center gap-1.5 min-w-0">
              <ChannelChip channel={c} />
              <button
                type="button"
                onClick={() => remove(c)}
                aria-label={`Remove ${c}`}
                title="Remove"
                className="w-6 h-6 shrink-0 flex items-center justify-center rounded-[4px] text-[#6b828c] hover:text-[#092E3F] hover:bg-gray-100 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      <AddMenu
        rule={rule}
        knownEmails={knownEmails}
        knownPhones={knownPhones}
        onAddItsm={onAddItsm}
      />
    </div>
  );
}

function ChannelChip({ channel }: { channel: string }) {
  const kind = channelKind(channel);
  const logo = kind === 'itsm' ? itsmLogo(channel) : null;
  return (
    <span
      title={kind === 'itsm' ? `Raises a ${channel} ticket` : channel}
      className="inline-flex items-center gap-1.5 min-w-0 max-w-full h-7 px-2.5 rounded-[4px] bg-[#2A96A8]/10 text-sm text-[#092E3F]"
    >
      {kind === 'email' && <Mail className="w-3.5 h-3.5 shrink-0 text-[#092E3F]/70" />}
      {kind === 'sms' && <Smartphone className="w-3.5 h-3.5 shrink-0 text-[#092E3F]/70" />}
      {kind === 'itsm' && (logo
        ? <img src={logo} alt="" className="w-3.5 h-3.5 shrink-0 object-contain" />
        : <Ticket className="w-3.5 h-3.5 shrink-0 text-[#092E3F]/70" />)}
      <span className="truncate">{channel}</span>
      {kind === 'itsm' && <span className="shrink-0 text-xs text-[#6b828c]">ticket</span>}
    </span>
  );
}

// ─── + Add ───────────────────────────────────────────────────────────────────
// One button, one menu: the two kinds you type (e-mail, SMS), the ITSMs that
// are already connected (a click, nothing to type), and a way to connect
// another. Choosing e-mail or SMS turns the menu into a field in place.

function AddMenu({ rule, knownEmails, knownPhones, onAddItsm }: {
  rule: NotifyRule;
  knownEmails: string[];
  knownPhones: string[];
  onAddItsm?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PersonKind | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => { setOpen(false); setMode(null); setDraft(''); setError(null); };

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  useEffect(() => { if (mode) inputRef.current?.focus(); }, [mode]);

  const add = (values: string[]) => setRuleChannels(rule.id, cs => [...cs, ...values.filter(v => !cs.includes(v))]);

  const submit = (raw: string) => {
    if (!mode) return;
    const meta = KIND_META[mode];
    const parts = meta.split(raw).map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) return;
    if (parts.some(p => !meta.valid(p))) { setError(meta.invalid); return; }
    add(parts);
    close();
  };

  const suggestions = mode
    ? (mode === 'email' ? knownEmails : knownPhones)
        .filter(k => !rule.channels.includes(k) && k.toLowerCase().includes(draft.trim().toLowerCase()))
        .slice(0, 4)
    : [];

  const item = 'w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#092E3F] text-left hover:bg-[#fafbfb] transition-colors disabled:opacity-50 disabled:hover:bg-transparent';

  return (
    <div ref={boxRef} className="relative mt-3">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border bg-white text-sm text-[#092E3F] transition-colors ${
          open ? 'border-[#2A96A8]' : 'border-[var(--stroke)] hover:border-[#2A96A8]'
        }`}
      >
        <Plus className="w-3.5 h-3.5" />
        Add
      </button>

      {open && (
        <div className="absolute left-0 top-10 z-30 w-[260px] bg-white border border-[var(--stroke)] rounded-[8px] shadow-lg overflow-hidden">
          {mode === null ? (
            <div className="py-1">
              <button type="button" className={item} onClick={() => setMode('email')}>
                <Mail className="w-4 h-4 text-[#6b828c]" />
                <span className="flex-1">E-mail</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#87999f]" />
              </button>
              <button type="button" className={item} onClick={() => setMode('sms')}>
                <Smartphone className="w-4 h-4 text-[#6b828c]" />
                <span className="flex-1">SMS</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#87999f]" />
              </button>

              <p className="px-3 pt-2.5 pb-1 mt-1 border-t border-[var(--stroke)] text-[10px] font-medium uppercase tracking-wide text-[#87999f]">
                Raise a ticket in
              </p>
              {CONNECTED_ITSM.map(itsm => {
                const on = rule.channels.includes(itsm);
                const logo = itsmLogo(itsm);
                return (
                  <button key={itsm} type="button" className={item} disabled={on} onClick={() => { add([itsm]); close(); }}>
                    {logo ? <img src={logo} alt="" className="w-4 h-4 object-contain" /> : <Ticket className="w-4 h-4 text-[#6b828c]" />}
                    <span className="flex-1">{itsm}</span>
                    {on && <Check className="w-3.5 h-3.5 text-[#2A96A8]" />}
                  </button>
                );
              })}
              {onAddItsm && (
                <button
                  type="button"
                  className={`${item} text-[#2A96A8] border-t border-[var(--stroke)] mt-1`}
                  onClick={() => { close(); onAddItsm(); }}
                >
                  <Plus className="w-4 h-4" />
                  <span className="flex-1">Add new ITSM</span>
                </button>
              )}
            </div>
          ) : (
            <div className="p-3">
              <button
                type="button"
                onClick={() => { setMode(null); setDraft(''); setError(null); }}
                className="inline-flex items-center gap-1 mb-2 text-xs text-[#6b828c] hover:text-[#092E3F] transition-colors"
              >
                <ArrowLeft className="w-3 h-3" />
                {mode === 'email' ? 'E-mail address' : 'Phone number for SMS'}
              </button>
              <input
                ref={inputRef}
                value={draft}
                onChange={e => { setDraft(e.target.value); setError(null); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); submit(draft); }
                  if (e.key === 'Escape') close();
                }}
                placeholder={KIND_META[mode].placeholder}
                aria-invalid={!!error}
                className={`w-full h-8 px-2.5 rounded-[4px] border bg-white text-sm text-[#092E3F] placeholder:text-[#87999f]
                            focus:outline-none focus:ring-2 ${
                              error ? 'border-red-400 focus:ring-red-200' : 'border-[var(--stroke)] focus:ring-[#2A96A8]/30 focus:border-[#2A96A8]'
                            }`}
              />
              {error && <p className="mt-1.5 text-[11px] text-red-600">{error}</p>}

              {suggestions.length > 0 && !error && (
                <div className="mt-2 -mx-3 border-t border-[var(--stroke)] pt-1">
                  <p className="px-3 pt-1.5 pb-1 text-[10px] font-medium uppercase tracking-wide text-[#87999f]">
                    Already notified elsewhere
                  </p>
                  {suggestions.map(s => (
                    <button key={s} type="button" className={`${item} py-1.5`} onClick={() => { add([s]); close(); }}>
                      <span className="truncate">{s}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 mt-3">
                <button
                  type="button"
                  onClick={close}
                  className="h-7 px-3 rounded-[4px] text-xs font-medium text-[#092E3F] hover:bg-gray-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => submit(draft)}
                  disabled={!draft.trim()}
                  className="h-7 px-3 rounded-[4px] bg-[#092E3F] text-xs font-medium text-white hover:bg-[#0d3d52] disabled:opacity-40 transition-colors"
                >
                  Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
