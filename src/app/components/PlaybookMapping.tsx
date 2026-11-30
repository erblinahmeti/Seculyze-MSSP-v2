import { useRef, useState } from 'react';
import { Check, ChevronRight, Download, RotateCw, Search } from 'lucide-react';
import SidePanel from './SidePanel';
import Dropdown from './Dropdown';
import { ACTION_BY_ID, type ActionId } from './flowRegister';
import {
  MAPPABLE_ACTIONS, ourPlaybookOf, theirPlaybooksOf, usePlaybookInstalls, type Resolution,
} from './playbookInstalls';
import { TENANTS } from './tenants';

// ─── Playbooks tab: which playbook each action runs, per customer ────────────
//
// Organised by action, because the question that brings someone here is
// "Isolate device can't be turned on for six customers — why", and the answer
// is a row. Each row counts how many customers run Seculyze's playbook, how
// many run one of their own, and how many have nothing — the last is the one
// that blocks automations, so it is the only number in colour.
//
// Opening a row lists every customer with a menu: Seculyze's playbook, or any
// of the customer's own incident- or alert-triggered playbooks. A mapping is
// set once here and every automation uses it.
//
// "To confirm" counts mappings nobody has checked yet — Seculyze's default
// and the ones the customer started with. Until one is confirmed, the first
// click on that action in the incidents table stops to ask which playbook it
// should run. Confirming here, in bulk, means it never has to.

type Filter = 'all' | 'unconfirmed' | 'none' | 'theirs' | 'ours';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unconfirmed', label: 'To confirm' },
  { id: 'none', label: 'Not set up' },
  { id: 'theirs', label: 'Their own' },
  { id: 'ours', label: 'Seculyze’s' },
];

const SEL =
  'h-8 px-2 bg-white border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F] ' +
  'cursor-pointer transition-colors hover:border-[#2A96A8] focus:outline-none focus:border-[#2A96A8]';

const count = (rs: Resolution[], k: Resolution['kind']) => rs.filter(r => r.kind === k).length;

export default function PlaybookMapping({ initialAction = null }: {
  /** Opened from an incident: start with this action's customers showing. */
  initialAction?: ActionId | null;
}) {
  const { statusOf, isConfirmed } = usePlaybookInstalls();
  const [open, setOpen] = useState<ActionId | null>(initialAction);

  return (
    <>
      <p className="text-sm text-[#5c707a] mb-3 max-w-3xl">
        Each action runs a playbook in the customer’s own Sentinel. Use Seculyze’s, or point the action at
        one the customer already has. An automation can’t be turned on for a customer where its action isn’t set up.
      </p>

      <div className="bg-white border border-[var(--stroke)] rounded-[8px] overflow-hidden">
        <div className="grid grid-cols-[minmax(160px,1.2fr)_minmax(200px,1.6fr)_96px_96px_96px_96px_32px] gap-3 px-4 py-2.5
                        border-b border-[var(--stroke)] text-[10px] font-medium uppercase tracking-wide text-[#87999f]">
          <span>Action</span>
          <span>Seculyze playbook</span>
          <span className="text-right">Seculyze’s</span>
          <span className="text-right">Their own</span>
          <span className="text-right">Not set up</span>
          <span className="text-right">To confirm</span>
          <span />
        </div>
        {MAPPABLE_ACTIONS.map(a => {
          const rs = TENANTS.map(t => statusOf(t, a));
          const none = count(rs, 'none');
          const toConfirm = TENANTS.filter((t, i) => rs[i].kind !== 'none' && !isConfirmed(t, a)).length;
          return (
            <button
              key={a}
              onClick={() => setOpen(a)}
              className="w-full grid grid-cols-[minmax(160px,1.2fr)_minmax(200px,1.6fr)_96px_96px_96px_96px_32px] gap-3 items-center
                         px-4 py-3 border-b border-gray-100 last:border-b-0 text-left hover:bg-[#fafbfb] transition-colors"
            >
              <span className="text-sm text-[#092E3F] truncate">{ACTION_BY_ID[a].name}</span>
              <span className="text-xs text-[#6b828c] truncate">{ourPlaybookOf(a)}</span>
              <span className="text-sm text-[#5c707a] text-right tabular-nums">{count(rs, 'ours')}</span>
              <span className="text-sm text-[#5c707a] text-right tabular-nums">{count(rs, 'theirs') || '—'}</span>
              <span className={`text-sm text-right tabular-nums ${none ? 'text-[#c2453d] font-medium' : 'text-[#87999f]'}`}>
                {none || '—'}
              </span>
              <span className={`text-sm text-right tabular-nums ${toConfirm ? 'text-[#092E3F]' : 'text-[#87999f]'}`}>
                {toConfirm || '—'}
              </span>
              <ChevronRight className="w-4 h-4 text-[#87999f] justify-self-end" />
            </button>
          );
        })}
      </div>

      {/* Keyed so each action opens on its own starting filter. */}
      <PlaybookMapPanel key={open ?? ''} action={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * Every customer for one action, each with its menu. Opened from the tab, or
 * from an automation with `tenants` set to just the customers it is missing.
 */
export function PlaybookMapPanel({ action, tenants, onClose, above }: {
  action: ActionId | null;
  /** Only these customers — the ones an automation is waiting on. */
  tenants?: string[];
  onClose: () => void;
  above?: boolean;
}) {
  const { statusOf, mapTo, switchToOurs, isPending, progressOf, isConfirmed, confirm } = usePlaybookInstalls();
  // Opens on whatever needs doing: customers with nothing set up, then
  // mappings nobody has confirmed, then everyone.
  const [filter, setFilter] = useState<Filter>(() => {
    if (tenants || !action) return 'all';
    const rs = TENANTS.map(t => ({ t, r: statusOf(t, action) }));
    if (rs.some(x => x.r.kind === 'none')) return 'none';
    if (rs.some(x => x.r.kind !== 'none' && !isConfirmed(x.t, action))) return 'unconfirmed';
    return 'all';
  });
  const [q, setQ] = useState('');
  // Rows that matched the filter stay until it changes, so mapping a customer
  // under "Not set up" does not pull its row out from under the cursor.
  const view = `${action}:${filter}`;
  const kept = useRef({ view, names: new Set<string>() });
  if (kept.current.view !== view) kept.current = { view, names: new Set() };

  if (!action) return null;

  // Sixty rows, read fresh each render — the store hook re-renders on every change.
  const rows = (tenants ?? TENANTS).map(t => ({ tenant: t, r: statusOf(t, action) }));

  const ours = ourPlaybookOf(action);
  const pendingConfirm = (x: { tenant: string; r: Resolution }) => x.r.kind !== 'none' && !isConfirmed(x.tenant, action);
  const matches = (k: Filter, x: { tenant: string; r: Resolution }) =>
    k === 'all' ? true : k === 'unconfirmed' ? pendingConfirm(x) : x.r.kind === k;
  const n = (k: Filter) => rows.filter(x => matches(k, x)).length;
  const shown = rows
    .filter(x => {
      const match = matches(filter, x);
      if (match) kept.current.names.add(x.tenant);
      return match || kept.current.names.has(x.tenant);
    })
    .filter(x => x.tenant.toLowerCase().includes(q.trim().toLowerCase()));
  const notSetUp = shown.filter(x => x.r.kind === 'none' && !isPending(x.tenant, ours)).map(x => x.tenant);
  const toConfirm = shown.filter(pendingConfirm).map(x => x.tenant);
  const progress = progressOf(ours);

  return (
    <SidePanel
      id={above ? 'playbook-map-quick' : 'playbook-map'}
      open
      onClose={onClose}
      width={620}
      above={above}
      header={
        <>
          <p className="text-[10px] font-medium uppercase tracking-wide text-white/50">Playbook mapping</p>
          <h2 className="text-base font-semibold text-white mt-0.5">{ACTION_BY_ID[action].name}</h2>
          <p className="text-xs text-white/60 mt-0.5">Seculyze’s playbook: {ours}</p>
        </>
      }
    >
      <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[var(--stroke)] space-y-3">
        <div className="flex items-center gap-1 bg-[#eef1f3] rounded-[8px] p-1 w-fit">
          {FILTERS.map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium transition-colors ${
                filter === f.id ? 'bg-white text-[#092E3F] shadow-sm' : 'text-[#092E3F]/60 hover:text-[#092E3F]'
              }`}
            >
              {f.label}
              <span className="text-[10px] text-[#87999f] tabular-nums">{n(f.id)}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#6b828c]" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Find a customer"
              className="w-full h-8 pl-8 pr-2 bg-white border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F]
                         placeholder:text-[#b7c4c9] focus:outline-none focus:border-[#2A96A8]"
            />
          </div>
          {progress ? (
            <span className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs text-[#5c707a] shrink-0">
              <RotateCw className="w-3.5 h-3.5 animate-spin" /> Installing… {progress.done} of {progress.total}
            </span>
          ) : notSetUp.length > 0 && (
            <button
              onClick={() => switchToOurs(notSetUp, action)}
              className="inline-flex items-center gap-1.5 h-8 px-3 shrink-0 bg-[#092e3f] text-white rounded-[8px]
                         text-xs font-medium hover:bg-[#092e3f]/90 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Install Seculyze’s on {notSetUp.length}
            </button>
          )}
          {toConfirm.length > 0 && (
            <button
              onClick={() => confirm(toConfirm, action)}
              title="Accept the playbook each of these customers runs now"
              className="inline-flex items-center gap-1.5 h-8 px-3 shrink-0 bg-white border border-[var(--stroke)] rounded-[8px]
                         text-xs font-medium text-[#1e7d8f] hover:border-[#2A96A8] transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              Confirm {toConfirm.length}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {shown.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-[#87999f]">
            {filter === 'none' ? 'Every customer is set up for this action.'
              : filter === 'unconfirmed' ? 'Every mapping for this action is confirmed.' : 'No customers match.'}
          </p>
        )}
        {shown.map(({ tenant, r }) => {
          const theirs = theirPlaybooksOf(tenant);
          const waiting = r.kind === 'none' && isPending(tenant, ours);
          return (
            <div key={tenant} className="flex items-center gap-3 px-5 py-2 border-b border-gray-100">
              <span className="w-32 shrink-0 text-sm text-[#092E3F] truncate">{tenant}</span>
              <div className="flex-1 min-w-0">
                <Dropdown
                  value={r.kind === 'ours' ? 'ours' : r.kind === 'theirs' ? `theirs:${r.playbook}` : ''}
                  onChange={v => (v === 'ours' ? switchToOurs([tenant], action) : mapTo(tenant, action, v.slice(7)))}
                  placeholder="Not set up — choose a playbook"
                  className={SEL}
                  options={[
                    { label: 'Seculyze', options: [{ value: 'ours', label: `${ours} · Seculyze` }] },
                    ...(theirs.length
                      ? [{ label: `${tenant}’s own`, options: theirs.map(p => ({ value: `theirs:${p}`, label: p })) }]
                      : []),
                  ]}
                />
              </div>
              <span className="w-24 shrink-0 text-right text-[11px]">
                {waiting ? (
                  <span className="inline-flex items-center gap-1 text-[#5c707a]"><RotateCw className="w-3 h-3 animate-spin" />Installing</span>
                ) : r.kind === 'none' ? (
                  <span className="text-[#c2453d] font-medium">Not set up</span>
                ) : r.kind === 'theirs' ? (
                  <span className="px-1.5 py-0.5 rounded-[4px] bg-[#2A96A8]/10 text-[#1e7d8f]">Their own</span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded-[4px] bg-[#eef1f3] text-[#5c707a]">Seculyze’s</span>
                )}
              </span>
              <span className="w-20 shrink-0 text-right text-[11px]">
                {r.kind === 'none' || waiting ? null : isConfirmed(tenant, action) ? (
                  <span className="inline-flex items-center gap-1 text-[#2f7d52]"><Check className="w-3 h-3" />Confirmed</span>
                ) : (
                  <button onClick={() => confirm([tenant], action)}
                    className="px-2 py-0.5 rounded-[4px] border border-[var(--stroke)] text-[#1e7d8f] font-medium hover:border-[#2A96A8]">
                    Confirm
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </SidePanel>
  );
}
