import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronRight, Download, RotateCw, Search } from 'lucide-react';
import SidePanel from './SidePanel';
import Dropdown from './Dropdown';
import { ACTION_BY_ID, type ActionId } from './flowRegister';
import {
  MAPPABLE_ACTIONS, ourPlaybookOf, theirPlaybooksOf, usePlaybookInstalls, type Resolution,
} from './playbookInstalls';
import { CheckAgainButton, PlaybookProblem, problemSummary } from './PlaybookProblem';
import { TENANTS } from './tenants';
import { OpenPlaybook } from './IncidentPlaybookConfirm';
import { useV2 } from './features';
import V2Tag from './V2Tag';
import { useWorkspace } from './WorkspaceContext';

// ─── Playbook Mapping: which playbook each action runs, per customer ────────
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
//
// That pop-up is v2, so in v1 confirming would do nothing: the column, the
// filter and the Confirm buttons only show with the playbookOnIncident switch
// on (features.ts, flipped on the Backlog page).
//
// A playbook can be mapped and still not run: Sentinel missing permission to
// start it, a connection nobody has signed in again, or the Logic App turned
// off (playbookInstalls.ts). Those are counted on their own as "Can't run",
// in amber, and each row says why and what to change. None of it can be
// fixed from Seculyze — the playbook is in the customer's own Azure — so the
// row links straight to it in Sentinel and checks again afterwards.
//
// In one customer's workspace there is nothing to count across: the question
// is "what does each action run here", so the page is that customer's actions
// with a menu on each row — the side panel's rows, turned the other way.

type Filter = 'all' | 'unconfirmed' | 'none' | 'broken' | 'theirs' | 'ours';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unconfirmed', label: 'To confirm' },
  { id: 'none', label: 'Not set up' },
  { id: 'broken', label: 'Can’t run' },
  { id: 'theirs', label: 'Their own' },
  { id: 'ours', label: 'Seculyze’s' },
];

const SEL =
  'h-8 px-2 bg-white border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F] ' +
  'cursor-pointer transition-colors hover:border-[#2A96A8] focus:outline-none focus:border-[#2A96A8]';

const gridOf = (confirming: boolean) => confirming
  ? 'grid-cols-[minmax(160px,1.2fr)_minmax(180px,1.4fr)_88px_88px_88px_88px_88px_32px]'
  : 'grid-cols-[minmax(160px,1.2fr)_minmax(180px,1.4fr)_88px_88px_88px_88px_32px]';

const count = (rs: Resolution[], k: Resolution['kind']) => rs.filter(r => r.kind === k).length;

const AMBER = 'text-[#9a6212]';

export default function PlaybookMapping({ initialAction = null }: {
  /** Opened from an incident: start with this action showing. */
  initialAction?: ActionId | null;
}) {
  const { single, tenant } = useWorkspace();
  return single && tenant
    ? <TenantPlaybookMapping tenant={tenant} initialAction={initialAction} />
    : <AllCustomersMapping initialAction={initialAction} />;
}

// ─── the single-tenant app: your own actions, with their menus ───────────────
//
// A separate app from the MSSP one: a company running Seculyze for itself,
// with no customers. So nothing here names the tenant — it is all "yours".

function TenantPlaybookMapping({ tenant, initialAction }: { tenant: string; initialAction: ActionId | null }) {
  const { statusOf, mapTo, switchToOurs, isPending, isConfirmed, confirm, problemOf } = usePlaybookInstalls();
  const CONFIRMING = useV2().playbookOnIncident;
  const theirs = theirPlaybooksOf(tenant);
  const rows = MAPPABLE_ACTIONS.map(a => {
    const ours = ourPlaybookOf(a);
    const r = statusOf(tenant, a);
    const problem = r.kind !== 'none' ? problemOf(tenant, r.playbook) : null;
    return { a, ours, r, problem, waiting: r.kind === 'none' && isPending(tenant, ours) };
  });
  const notSetUp = rows.filter(x => x.r.kind === 'none' && !x.waiting);
  const installing = rows.filter(x => x.waiting).length;
  const broken = rows.filter(x => x.problem);
  const setUp = rows.length - notSetUp.length - installing;
  const toConfirm = rows.filter(x => x.r.kind !== 'none' && !isConfirmed(tenant, x.a)).map(x => x.a);

  // Opened from an incident: that action's row is marked and scrolled to.
  const marked = useRef<HTMLDivElement>(null);
  useEffect(() => { marked.current?.scrollIntoView({ block: 'center' }); }, []);

  // Written out whole both times: Tailwind only builds a class it can read in full.
  const GRID_T = CONFIRMING
    ? 'grid-cols-[minmax(160px,1fr)_minmax(240px,1.6fr)_32px_110px_88px]'
    : 'grid-cols-[minmax(160px,1fr)_minmax(240px,1.6fr)_32px_110px]';

  return (
    <>
      <p className="text-sm text-[#5c707a] mb-3 max-w-3xl">
        Each action runs a playbook in your Sentinel. Use Seculyze’s, or point the action at one you
        already have. An automation can’t use an action that isn’t set up.
      </p>

      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <p className="text-sm text-[#092E3F]">
          <span className="font-bold tabular-nums">{setUp} of {rows.length}</span> actions set up
          {notSetUp.length > 0 && <span className="text-[#c2453d] font-medium"> · {notSetUp.length} not set up</span>}
          {broken.length > 0 && (
            <span className={`${AMBER} font-medium`} title={problemSummary(broken.map(x => x.problem!))}>
              {' '}· {broken.length} can’t run
            </span>
          )}
          {installing > 0 && (
            <span className="inline-flex items-center gap-1 text-[#5c707a]"> · <RotateCw className="w-3.5 h-3.5 animate-spin" /> installing {installing}</span>
          )}
        </p>
        <span className="flex-1" />
        <CheckAgainButton items={broken.map(x => ({ tenant, playbook: (x.r as { playbook: string }).playbook }))} />
        {CONFIRMING && toConfirm.length > 0 && (
          <button
            onClick={() => toConfirm.forEach(a => confirm([tenant], a))}
            title="Accept the playbook each of these actions runs now"
            className="inline-flex items-center gap-1.5 h-8 px-3 bg-white border border-[var(--stroke)] rounded-[8px]
                       text-xs font-medium text-[#1e7d8f] hover:border-[#2A96A8] transition-colors"
          >
            <V2Tag feature="playbookOnIncident" /><Check className="w-3.5 h-3.5" /> Confirm {toConfirm.length}
          </button>
        )}
        {notSetUp.length > 0 && (
          <button
            onClick={() => notSetUp.forEach(x => switchToOurs([tenant], x.a))}
            className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#092e3f] text-white rounded-[8px]
                       text-xs font-medium hover:bg-[#092e3f]/90 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Install Seculyze’s on {notSetUp.length} {notSetUp.length === 1 ? 'action' : 'actions'}
          </button>
        )}
      </div>

      <div className="bg-white border border-[var(--stroke)] rounded-[8px] overflow-hidden">
        <div className={`grid ${GRID_T} gap-3 px-4 py-2.5
                        border-b border-[var(--stroke)] text-[10px] font-medium uppercase tracking-wide text-[#87999f]`}>
          <span>Action</span>
          <span>Playbook it runs</span>
          <span />
          <span className="text-right">Source</span>
          {CONFIRMING && <span className="text-right inline-flex items-center justify-end gap-1"><V2Tag feature="playbookOnIncident" />Confirmed</span>}
        </div>
        {rows.map(({ a, ours, r, waiting, problem }) => (
          <div
            key={a}
            ref={a === initialAction ? marked : undefined}
            className={`grid ${GRID_T} gap-x-3 gap-y-2 items-center px-4 py-2.5 border-b border-gray-100 last:border-b-0 ${
              a === initialAction ? 'bg-[#2A96A8]/[0.06] shadow-[inset_3px_0_0_#2A96A8]' : ''
            }`}
          >
            <span className="min-w-0">
              <span className="block text-sm text-[#092E3F] truncate">{ACTION_BY_ID[a].name}</span>
              {a === initialAction && <span className="block text-[11px] text-[#1e7d8f]">From the incident you were on</span>}
            </span>
            <Dropdown
              value={r.kind === 'ours' ? 'ours' : r.kind === 'theirs' ? `theirs:${r.playbook}` : ''}
              onChange={v => (v === 'ours' ? switchToOurs([tenant], a) : mapTo(tenant, a, v.slice(7)))}
              placeholder="Not set up — choose a playbook"
              className={SEL}
              options={[
                { label: 'Seculyze', options: [{ value: 'ours', label: `${ours} · Seculyze` }] },
                ...(theirs.length ? [{ label: 'Your own', options: theirs.map(p => ({ value: `theirs:${p}`, label: p })) }] : []),
              ]}
            />
            {r.kind !== 'none' && r.playbook ? <OpenPlaybook client={tenant} playbook={r.playbook} /> : <span />}
            <span className="text-right text-[11px]">
              {waiting ? (
                <span className="inline-flex items-center gap-1 text-[#5c707a]"><RotateCw className="w-3 h-3 animate-spin" />Installing</span>
              ) : r.kind === 'none' ? (
                <span className="text-[#c2453d] font-medium">Not set up</span>
              ) : r.kind === 'theirs' ? (
                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#2A96A8]/10 text-[#1e7d8f]">Your own</span>
              ) : (
                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#eef1f3] text-[#5c707a]">Seculyze’s</span>
              )}
            </span>
            {CONFIRMING && (
              <span className="text-right text-[11px]">
                {r.kind === 'none' || waiting ? null : isConfirmed(tenant, a) ? (
                  <span className="inline-flex items-center gap-1 text-[#2f7d52]"><Check className="w-3 h-3" />Confirmed</span>
                ) : (
                  <button onClick={() => confirm([tenant], a)}
                    className="px-2 py-0.5 rounded-[4px] border border-[var(--stroke)] text-[#1e7d8f] font-medium hover:border-[#2A96A8]">
                    Confirm
                  </button>
                )}
              </span>
            )}
            {problem && r.kind !== 'none' && (
              <div className="[grid-column:2/-1]">
                <PlaybookProblem tenant={tenant} action={a} playbook={r.playbook} single />
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

// ─── every customer: one row per action, counted ─────────────────────────────

function AllCustomersMapping({ initialAction }: { initialAction: ActionId | null }) {
  const { statusOf, isConfirmed, problemOf } = usePlaybookInstalls();
  const CONFIRMING = useV2().playbookOnIncident;
  const GRID = gridOf(CONFIRMING);
  const [open, setOpen] = useState<ActionId | null>(initialAction);

  // Every mapping that can't run, across every action and customer.
  const broken = MAPPABLE_ACTIONS.flatMap(a => TENANTS.flatMap(t => {
    const r = statusOf(t, a);
    const problem = r.kind !== 'none' ? problemOf(t, r.playbook) : null;
    return problem && r.kind !== 'none' ? [{ tenant: t, action: a, playbook: r.playbook, problem }] : [];
  }));
  const brokenTenants = new Set(broken.map(b => b.tenant)).size;

  return (
    <>
      <p className="text-sm text-[#5c707a] mb-3 max-w-3xl">
        Each action runs a playbook in the customer’s own Sentinel. Use Seculyze’s, or point the action at
        one the customer already has. An automation can’t be turned on for a customer where its action isn’t set up.
      </p>

      {broken.length > 0 && (
        <div className="flex items-center gap-3 mb-3 px-4 py-2.5 bg-[#fdf6e9] border border-[#f0dfbf] rounded-[8px]">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#c07d1e]" />
          <p className="flex-1 min-w-0 text-xs text-[#5c4a2a]">
            <span className={`font-semibold ${AMBER}`}>
              {broken.length} {broken.length === 1 ? 'playbook' : 'playbooks'} can’t run
            </span>
            {' '}for {brokenTenants} {brokenTenants === 1 ? 'customer' : 'customers'} — {problemSummary(broken.map(b => b.problem))}.
            {' '}Automations that use them do nothing there until they’re fixed in the customer’s Sentinel.
          </p>
          <CheckAgainButton items={broken} />
        </div>
      )}

      <div className="bg-white border border-[var(--stroke)] rounded-[8px] overflow-hidden">
        <div className={`grid ${GRID} gap-3 px-4 py-2.5
                        border-b border-[var(--stroke)] text-[10px] font-medium uppercase tracking-wide text-[#87999f]`}>
          <span>Action</span>
          <span>Seculyze playbook</span>
          <span className="text-right">Seculyze’s</span>
          <span className="text-right">Their own</span>
          <span className="text-right">Not set up</span>
          <span className="text-right">Can’t run</span>
          {CONFIRMING && <span className="text-right inline-flex items-center justify-end gap-1"><V2Tag feature="playbookOnIncident" />To confirm</span>}
          <span />
        </div>
        {MAPPABLE_ACTIONS.map(a => {
          const rs = TENANTS.map(t => statusOf(t, a));
          const none = count(rs, 'none');
          const cant = broken.filter(b => b.action === a).length;
          const toConfirm = TENANTS.filter((t, i) => rs[i].kind !== 'none' && !isConfirmed(t, a)).length;
          return (
            <button
              key={a}
              onClick={() => setOpen(a)}
              className={`w-full grid ${GRID} gap-3 items-center
                         px-4 py-3 border-b border-gray-100 last:border-b-0 text-left hover:bg-[#fafbfb] transition-colors`}
            >
              <span className="text-sm text-[#092E3F] truncate">{ACTION_BY_ID[a].name}</span>
              <span className="text-xs text-[#6b828c] truncate">{ourPlaybookOf(a)}</span>
              <span className="text-sm text-[#5c707a] text-right tabular-nums">{count(rs, 'ours')}</span>
              <span className="text-sm text-[#5c707a] text-right tabular-nums">{count(rs, 'theirs') || '—'}</span>
              <span className={`text-sm text-right tabular-nums ${none ? 'text-[#c2453d] font-medium' : 'text-[#87999f]'}`}>
                {none || '—'}
              </span>
              <span className={`text-sm text-right tabular-nums ${cant ? `${AMBER} font-medium` : 'text-[#87999f]'}`}>
                {cant || '—'}
              </span>
              {CONFIRMING && (
                <span className={`text-sm text-right tabular-nums ${toConfirm ? 'text-[#092E3F]' : 'text-[#87999f]'}`}>
                  {toConfirm || '—'}
                </span>
              )}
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
 * Every customer for one action, each with its menu. Opened from the page, or
 * from an automation with `tenants` set to just the customers it is missing.
 */
export function PlaybookMapPanel({ action, tenants, onClose, above }: {
  action: ActionId | null;
  /** Only these customers — the ones an automation is waiting on. */
  tenants?: string[];
  onClose: () => void;
  above?: boolean;
}) {
  const { statusOf, mapTo, switchToOurs, isPending, progressOf, isConfirmed, confirm, problemOf } = usePlaybookInstalls();
  const CONFIRMING = useV2().playbookOnIncident;
  const single = useWorkspace().single;
  const problemFor = (t: string, r: Resolution) => (r.kind !== 'none' ? problemOf(t, r.playbook) : null);
  // Opens on whatever needs doing: customers with nothing set up, then
  // playbooks that can't run, then mappings nobody has confirmed, then everyone.
  const [chosen, setFilter] = useState<Filter>(() => {
    if (tenants || !action) return 'all';
    const rs = TENANTS.map(t => ({ t, r: statusOf(t, action) }));
    if (rs.some(x => x.r.kind === 'none')) return 'none';
    if (rs.some(x => problemFor(x.t, x.r))) return 'broken';
    if (CONFIRMING && rs.some(x => x.r.kind !== 'none' && !isConfirmed(x.t, action))) return 'unconfirmed';
    return 'all';
  });
  // Switching v2 off while "To confirm" is chosen falls back to everyone.
  const filter: Filter = chosen === 'unconfirmed' && !CONFIRMING ? 'all' : chosen;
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
    k === 'all' ? true : k === 'unconfirmed' ? pendingConfirm(x)
      : k === 'broken' ? !!problemFor(x.tenant, x.r) : x.r.kind === k;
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
  const fixable = shown.flatMap(x => (x.r.kind !== 'none' ? [{ tenant: x.tenant, playbook: x.r.playbook }] : []));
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
          {FILTERS.filter(f => CONFIRMING || f.id !== 'unconfirmed').map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium transition-colors ${
                filter === f.id ? 'bg-white text-[#092E3F] shadow-sm' : 'text-[#092E3F]/60 hover:text-[#092E3F]'
              }`}
            >
              {f.id === 'unconfirmed' && <V2Tag feature="playbookOnIncident" />}
              {f.label}
              <span className={`text-[10px] tabular-nums ${
                f.id === 'broken' && n(f.id) ? 'text-[#c07d1e] font-semibold' : 'text-[#87999f]'
              }`}>{n(f.id)}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-[140px]">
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
          <CheckAgainButton items={fixable} />
          {CONFIRMING && toConfirm.length > 0 && (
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
              : filter === 'broken' ? 'Every playbook for this action can run.'
              : filter === 'unconfirmed' ? 'Every mapping for this action is confirmed.' : 'No customers match.'}
          </p>
        )}
        {shown.map(({ tenant, r }) => {
          const theirs = theirPlaybooksOf(tenant);
          const waiting = r.kind === 'none' && isPending(tenant, ours);
          return (
            <div key={tenant} className="px-5 py-2 border-b border-gray-100">
            <div className="flex items-center gap-3">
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
              {/* Kept as a gap when there is nothing to open, so the column lines up. */}
              {r.kind !== 'none' && r.playbook
                ? <OpenPlaybook client={tenant} playbook={r.playbook} />
                : <span className="w-8 shrink-0" />}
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
              {CONFIRMING && <span className="w-20 shrink-0 text-right text-[11px]">
                {r.kind === 'none' || waiting ? null : isConfirmed(tenant, action) ? (
                  <span className="inline-flex items-center gap-1 text-[#2f7d52]"><Check className="w-3 h-3" />Confirmed</span>
                ) : (
                  <button onClick={() => confirm([tenant], action)}
                    className="px-2 py-0.5 rounded-[4px] border border-[var(--stroke)] text-[#1e7d8f] font-medium hover:border-[#2A96A8]">
                    Confirm
                  </button>
                )}
              </span>}
            </div>
            {r.kind !== 'none' && problemFor(tenant, r) && (
              <div className="mt-1.5 ml-[140px]">
                <PlaybookProblem tenant={tenant} action={action} playbook={r.playbook} single={single} />
              </div>
            )}
            </div>
          );
        })}
      </div>
    </SidePanel>
  );
}
